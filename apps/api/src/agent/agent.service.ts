import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import {
  placeholderSerial,
  type AgentDeviceReport,
  type AgentReportResponse,
  type DeviceDetailDto,
  type DeviceDto,
} from '@netstock/shared';
import { Prisma } from '../generated/prisma/client.js';
import { DevicesService, type Actor } from '../devices/devices.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AgentPrincipal } from './agent-key.guard.js';

/** Brand that receives models reported by the agent that are not in the catalog yet. */
const AGENT_BRAND = 'MikroTik';

const comparable = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const withoutHistory = ({ events: _events, warnings: _warnings, ...device }: DeviceDetailDto): DeviceDto =>
  device;

@Injectable()
export class AgentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly devices: DevicesService,
  ) {}

  /**
   * Upsert of a device seen by the agent. Matching order:
   * 1. the real serial; 2. the provisional serial built from the MAC (a device that needed Netinstall);
   * 3. for reports without serial, the latest device with that MAC.
   * Updates go through DevicesService so they land in the history like any other change.
   */
  async report(input: AgentDeviceReport, agent: AgentPrincipal): Promise<AgentReportResponse> {
    const branchId = await this.resolveBranch(input.branch, agent);
    const { modelId, created: modelCreated } = await this.resolveModel(input.model);
    const actor: Actor = {
      userId: null,
      label: `agent:${agent.name}`,
      source: 'AGENT',
      branchId,
      occurredAt: input.detectedAt,
    };
    const modelNote = modelCreated ? `Modelo "${input.model}" agregado al catálogo por el agente` : null;
    const note = [input.notes, modelNote].filter(Boolean).join(' · ') || null;

    const existing = await this.findExisting(input);
    if (!existing) {
      const device = await this.devices.create(
        {
          serial: input.serial ?? placeholderSerial(input.mac),
          mac: input.mac,
          gponSn: null,
          extraIds: null,
          modelId,
          status: input.status,
          notes: note,
          firmware: input.firmware ?? null,
          identity: input.identity ?? null,
          source: 'AGENT',
          branchId,
        },
        actor,
      );
      return { action: 'created', modelCreated, device: withoutHistory(device) };
    }

    const device = await this.devices.update(
      existing.id,
      {
        // A real serial replaces the provisional one; a report without serial never clears it.
        serial: input.serial && input.serial !== existing.serial ? input.serial : undefined,
        mac: input.mac,
        modelId,
        status: input.status,
        firmware: input.firmware ?? undefined,
        identity: input.identity ?? undefined,
        branchId: branchId ?? undefined,
        eventNote: note,
      },
      actor,
    );
    return { action: 'updated', modelCreated, device: withoutHistory(device) };
  }

  private async findExisting(input: AgentDeviceReport): Promise<{ id: string; serial: string } | null> {
    const select = { id: true, serial: true } as const;
    if (input.serial) {
      const bySerial = await this.prisma.device.findUnique({ where: { serial: input.serial }, select });
      if (bySerial) return bySerial;
    }
    const provisional = await this.prisma.device.findUnique({
      where: { serial: placeholderSerial(input.mac) },
      select,
    });
    if (provisional) return provisional;
    if (input.serial) return null;
    return this.prisma.device.findFirst({
      where: { mac: input.mac },
      orderBy: { updatedAt: 'desc' },
      select,
    });
  }

  private async resolveBranch(code: string | undefined, agent: AgentPrincipal): Promise<string | null> {
    if (!code) return agent.branchId;
    const branch = await this.prisma.branch.findUnique({ where: { code } });
    if (!branch)
      throw new BadRequestException({
        statusCode: 400,
        code: 'UNKNOWN_BRANCH',
        message: `La sucursal ${code} no existe`,
      });
    if (agent.branchId && agent.branchId !== branch.id) {
      throw new ForbiddenException('Esta API key solo puede registrar equipos de su sucursal');
    }
    return branch.id;
  }

  /** Finds the catalog model by name or alias (ignoring case and punctuation), or creates it under MikroTik. */
  private async resolveModel(reported: string): Promise<{ modelId: string; created: boolean }> {
    const target = comparable(reported);
    const models = await this.prisma.deviceModel.findMany({
      select: { id: true, name: true, aliases: true, brand: { select: { name: true } } },
    });
    const matches = models.filter((m) => [m.name, ...m.aliases].some((n) => comparable(n) === target));
    const match = matches.find((m) => m.brand.name.toLowerCase() === AGENT_BRAND.toLowerCase()) ?? matches[0];
    if (match) return { modelId: match.id, created: false };

    const brand =
      (await this.prisma.brand.findFirst({
        where: { name: { equals: AGENT_BRAND, mode: 'insensitive' } },
      })) ?? (await this.prisma.brand.create({ data: { name: AGENT_BRAND } }));
    try {
      const model = await this.prisma.deviceModel.create({
        data: { brandId: brand.id, name: reported, type: 'ROUTER', aliases: [reported] },
      });
      return { modelId: model.id, created: true };
    } catch (err) {
      // Two reports of a new model at once: the other request created it first.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const model = await this.prisma.deviceModel.findUniqueOrThrow({
          where: { brandId_name: { brandId: brand.id, name: reported } },
        });
        return { modelId: model.id, created: false };
      }
      throw err;
    }
  }
}
