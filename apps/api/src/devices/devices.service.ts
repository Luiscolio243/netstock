import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type {
  CreateDeviceData,
  DeviceDetailDto,
  DeviceDto,
  ListDevicesQuery,
  Paginated,
  UpdateDeviceData,
} from '@netstock/shared';
import { Prisma, type EventType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { StorageService, type StoredObject } from '../storage/storage.service.js';
import {
  deviceInclude,
  eventInclude,
  toDeviceDetailDto,
  toDeviceDto,
  type DeviceWithRelations,
} from './device.mapper.js';

/** Who performed an action: a logged-in user now, the MikroTik agent in phase 3. */
export interface Actor {
  userId: string | null;
  /** Free-form label for non-user actors, e.g. "agent:LMM". */
  label?: string;
  branchId: string | null;
}

export interface UploadedPhoto {
  buffer: Buffer;
  mimetype: string;
}

/** Fields whose changes are written to the event history. */
const TRACKED_FIELDS = ['serial', 'mac', 'gponSn', 'extraIds', 'modelId', 'notes', 'branchId'] as const;
type TrackedField = (typeof TRACKED_FIELDS)[number];

const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

@Injectable()
export class DevicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async create(input: CreateDeviceData, actor: Actor): Promise<DeviceDetailDto> {
    await this.assertModelUsable(input.modelId);
    await this.assertSerialFree(input.serial);
    const branchId = await this.resolveBranchId(input.branchId, actor);

    try {
      // Nested create: the device and its CREATED event are written atomically.
      const device = await this.prisma.device.create({
        data: {
          serial: input.serial,
          mac: input.mac ?? null,
          gponSn: input.gponSn ?? null,
          extraIds: input.extraIds ?? Prisma.DbNull,
          modelId: input.modelId,
          status: input.status,
          notes: input.notes ?? null,
          source: input.source,
          branchId,
          createdById: actor.userId,
          events: {
            create: {
              type: 'CREATED',
              toStatus: input.status,
              notes: input.notes ?? null,
              actorUserId: actor.userId,
              actorLabel: actor.label ?? null,
            },
          },
        },
      });
      return this.findOne(device.id);
    } catch (err) {
      // Two technicians scanning the same device at the same moment: the unique index decides.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        await this.assertSerialFree(input.serial);
      }
      throw err;
    }
  }

  async findAll(query: ListDevicesQuery): Promise<Paginated<DeviceDto>> {
    const where = this.buildWhere(query);
    const [total, devices] = await this.prisma.$transaction([
      this.prisma.device.count({ where }),
      this.prisma.device.findMany({
        where,
        include: deviceInclude,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
    ]);
    return { items: devices.map(toDeviceDto), total, page: query.page, pageSize: query.pageSize };
  }

  async findOne(id: string): Promise<DeviceDetailDto> {
    const device = await this.prisma.device.findUnique({ where: { id }, include: deviceInclude });
    if (!device) throw new NotFoundException('Equipo no encontrado');
    return this.toDetail(device);
  }

  async lookupBySerial(serial: string): Promise<DeviceDetailDto> {
    const device = await this.prisma.device.findUnique({ where: { serial }, include: deviceInclude });
    if (!device) {
      throw new NotFoundException({
        statusCode: 404,
        code: 'DEVICE_NOT_FOUND',
        message: 'Serial no registrado',
      });
    }
    return this.toDetail(device);
  }

  /**
   * Applies changes and records exactly one history event:
   * STATUS_CHANGED if the status moved, UPDATED if other fields changed,
   * RESCANNED if nothing changed (a technician checked the device again).
   */
  async update(id: string, input: UpdateDeviceData, actor: Actor): Promise<DeviceDetailDto> {
    const current = await this.prisma.device.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Equipo no encontrado');

    if (input.serial !== undefined && input.serial !== current.serial)
      await this.assertSerialFree(input.serial);
    if (input.modelId !== undefined && input.modelId !== current.modelId) {
      await this.assertModelUsable(input.modelId);
    }
    // Moving to another branch must target an active one; keeping the current branch is always fine.
    if (input.branchId && input.branchId !== current.branchId)
      await this.resolveBranchId(input.branchId, actor);

    const changes = diffTracked(current, input);
    const statusChanged = input.status !== undefined && input.status !== current.status;
    const type: EventType = statusChanged
      ? 'STATUS_CHANGED'
      : Object.keys(changes).length > 0
        ? 'UPDATED'
        : 'RESCANNED';

    const data: Prisma.DeviceUncheckedUpdateInput = {
      events: {
        create: {
          type,
          fromStatus: statusChanged ? current.status : null,
          toStatus: statusChanged ? input.status : null,
          changes: Object.keys(changes).length ? (changes as Prisma.InputJsonValue) : Prisma.DbNull,
          notes: input.eventNote ?? null,
          actorUserId: actor.userId,
          actorLabel: actor.label ?? null,
        },
      },
    };
    if (statusChanged) data.status = input.status;
    for (const field of Object.keys(changes) as TrackedField[]) {
      const value = input[field];
      data[field] = field === 'extraIds' && value === null ? Prisma.DbNull : (value as never);
    }

    try {
      await this.prisma.device.update({ where: { id }, data });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && input.serial) {
        await this.assertSerialFree(input.serial);
      }
      throw err;
    }
    return this.findOne(id);
  }

  async remove(id: string): Promise<void> {
    const device = await this.prisma.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Equipo no encontrado');
    await this.prisma.device.delete({ where: { id } });
    if (device.photoKey) await this.storage.delete(device.photoKey);
  }

  async setPhoto(id: string, file: UploadedPhoto | undefined, actor: Actor): Promise<DeviceDetailDto> {
    if (!file) throw new BadRequestException('Falta la foto (campo "photo")');
    const ext = PHOTO_TYPES[file.mimetype];
    if (!ext || !looksLikeImage(file.buffer)) {
      throw new UnsupportedMediaTypeException('Formato no soportado: usa JPG, PNG o WebP');
    }
    const device = await this.prisma.device.findUnique({ where: { id } });
    if (!device) throw new NotFoundException('Equipo no encontrado');

    const key = `devices/${id}/${randomUUID()}.${ext}`;
    await this.storage.put(key, file.buffer);
    await this.prisma.device.update({
      where: { id },
      data: {
        photoKey: key,
        events: {
          create: {
            type: 'UPDATED',
            changes: { photo: [device.photoKey ? 'anterior' : null, 'nueva'] },
            actorUserId: actor.userId,
            actorLabel: actor.label ?? null,
          },
        },
      },
    });
    if (device.photoKey) await this.storage.delete(device.photoKey);
    return this.findOne(id);
  }

  async getPhoto(id: string): Promise<StoredObject> {
    const device = await this.prisma.device.findUnique({ where: { id }, select: { photoKey: true } });
    const photo = device?.photoKey ? await this.storage.get(device.photoKey) : null;
    if (!photo) throw new NotFoundException('El equipo no tiene foto');
    return photo;
  }

  // ---------- helpers ----------

  private async toDetail(device: DeviceWithRelations): Promise<DeviceDetailDto> {
    const [events, warnings] = await Promise.all([
      this.prisma.deviceEvent.findMany({
        where: { deviceId: device.id },
        include: eventInclude,
        orderBy: { createdAt: 'desc' },
      }),
      this.findIdentifierWarnings(device),
    ]);
    return toDeviceDetailDto(device, events, warnings);
  }

  /** A MAC or GPON SN shared with another device usually means a misread label. */
  private async findIdentifierWarnings(device: DeviceWithRelations): Promise<string[]> {
    const checks: Array<{ field: 'mac' | 'gponSn'; label: string; value: string | null }> = [
      { field: 'mac', label: 'La MAC', value: device.mac },
      { field: 'gponSn', label: 'El GPON SN', value: device.gponSn },
    ];
    const warnings: string[] = [];
    for (const { field, label, value } of checks) {
      if (!value) continue;
      const others = await this.prisma.device.findMany({
        where: { [field]: value, id: { not: device.id } },
        select: { serial: true },
        take: 5,
      });
      if (others.length) {
        warnings.push(`${label} ${value} también aparece en: ${others.map((o) => o.serial).join(', ')}`);
      }
    }
    return warnings;
  }

  private buildWhere(query: ListDevicesQuery): Prisma.DeviceWhereInput {
    const where: Prisma.DeviceWhereInput = {
      status: query.status,
      modelId: query.modelId,
      branchId: query.branchId,
    };
    if (query.brandId) where.model = { brandId: query.brandId };
    if (query.from || query.to) where.createdAt = { gte: query.from, lte: query.to };
    if (query.q) {
      const contains = { contains: query.q, mode: 'insensitive' as const };
      where.OR = [{ serial: contains }, { mac: contains }, { gponSn: contains }, { notes: contains }];
    }
    return where;
  }

  /** 409 carries the existing device so the client can show it right away without another request. */
  private async assertSerialFree(serial: string): Promise<void> {
    const existing = await this.prisma.device.findUnique({ where: { serial }, include: deviceInclude });
    if (existing) {
      throw new ConflictException({
        statusCode: 409,
        code: 'DEVICE_EXISTS',
        message: `El serial ${serial} ya está registrado`,
        deviceId: existing.id,
        device: toDeviceDto(existing),
      });
    }
  }

  private async assertModelUsable(modelId: string): Promise<void> {
    const model = await this.prisma.deviceModel.findUnique({
      where: { id: modelId },
      select: { active: true, brand: { select: { active: true } } },
    });
    if (!model) throw new BadRequestException('El modelo seleccionado no existe');
    if (!model.active || !model.brand.active)
      throw new BadRequestException('El modelo o la marca están desactivados');
  }

  /** Explicit branch if given, otherwise the user's branch, otherwise the first active branch. */
  private async resolveBranchId(requested: string | null | undefined, actor: Actor): Promise<string> {
    if (requested) {
      const branch = await this.prisma.branch.findUnique({ where: { id: requested } });
      if (!branch) throw new BadRequestException('Sucursal inválida');
      if (!branch.active) throw new BadRequestException(`La sucursal ${branch.name} está desactivada`);
      return branch.id;
    }
    if (actor.branchId) return actor.branchId;
    const fallback = await this.prisma.branch.findFirst({
      where: { active: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!fallback) throw new BadRequestException('No hay sucursales configuradas');
    return fallback.id;
  }
}

/** Returns { field: [before, after] } for tracked fields present in the input that actually changed. */
export function diffTracked(
  current: Record<TrackedField, unknown>,
  input: Partial<Record<TrackedField, unknown>>,
): Record<string, [unknown, unknown]> {
  const changes: Record<string, [unknown, unknown]> = {};
  for (const field of TRACKED_FIELDS) {
    const next = input[field];
    if (next === undefined) continue;
    const before = current[field] ?? null;
    if (JSON.stringify(before) !== JSON.stringify(next ?? null)) changes[field] = [before, next ?? null];
  }
  return changes;
}

/** Checks magic bytes so a renamed non-image file is rejected even if the client lies about its type. */
function looksLikeImage(buf: Buffer): boolean {
  if (buf.length < 12) return false;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  return jpeg || png || webp;
}
