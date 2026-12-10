import type { DeviceDetailDto, DeviceDto, DeviceEventDto } from '@netstock/shared';
import type { Prisma } from '../generated/prisma/client.js';

export const deviceInclude = {
  model: { select: { id: true, name: true, type: true, brand: { select: { id: true, name: true } } } },
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.DeviceInclude;

export const eventInclude = {
  actor: { select: { id: true, name: true, username: true } },
} satisfies Prisma.DeviceEventInclude;

export type DeviceWithRelations = Prisma.DeviceGetPayload<{ include: typeof deviceInclude }>;
export type EventWithActor = Prisma.DeviceEventGetPayload<{ include: typeof eventInclude }>;

export function toDeviceDto(device: DeviceWithRelations): DeviceDto {
  return {
    id: device.id,
    serial: device.serial,
    mac: device.mac,
    gponSn: device.gponSn,
    firmware: device.firmware,
    identity: device.identity,
    extraIds: (device.extraIds as Record<string, string> | null) ?? null,
    status: device.status,
    notes: device.notes,
    hasPhoto: Boolean(device.photoKey),
    source: device.source,
    model: device.model,
    branch: device.branch,
    createdBy: device.createdBy,
    createdAt: device.createdAt.toISOString(),
    updatedAt: device.updatedAt.toISOString(),
  };
}

export function toEventDto(event: EventWithActor, names?: Map<string, string>): DeviceEventDto {
  const changes = (event.changes as Record<string, [unknown, unknown]> | null) ?? null;
  const eventNames: Record<string, string> = {};
  for (const field of ['modelId', 'branchId']) {
    for (const id of changes?.[field] ?? []) {
      const name = typeof id === 'string' ? names?.get(id) : undefined;
      if (name) eventNames[id as string] = name;
    }
  }
  return {
    id: event.id,
    type: event.type,
    fromStatus: event.fromStatus,
    toStatus: event.toStatus,
    changes,
    notes: event.notes,
    actorLabel: event.actorLabel,
    actor: event.actor,
    source: event.source,
    ...(Object.keys(eventNames).length ? { names: eventNames } : {}),
    createdAt: event.createdAt.toISOString(),
  };
}

export function toDeviceDetailDto(
  device: DeviceWithRelations,
  events: EventWithActor[],
  warnings: string[],
  names?: Map<string, string>,
): DeviceDetailDto {
  return { ...toDeviceDto(device), events: events.map((e) => toEventDto(e, names)), warnings };
}
