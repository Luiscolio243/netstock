import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { agentDeviceReportSchema, type AgentDeviceReportInput } from '@netstock/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DevicesService } from '../devices/devices.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { AgentPrincipal } from './agent-key.guard.js';
import { AgentService } from './agent.service.js';

const agent: AgentPrincipal = { keyId: 'key-1', name: 'Banco LMM', branchId: null };
const MAC = '48:8F:5A:01:02:03';

const parse = (input: Partial<AgentDeviceReportInput>) =>
  agentDeviceReportSchema.parse({ mac: MAC, model: 'RBLHG-5nD', status: 'RECOVERED', ...input });

const detail = (overrides: Record<string, unknown> = {}) => ({
  id: 'dev-1',
  serial: 'HD208A1B2C3',
  events: [{ id: 'e1' }],
  warnings: [],
  ...overrides,
});

function makePrisma() {
  return {
    device: { findUnique: vi.fn().mockResolvedValue(null), findFirst: vi.fn().mockResolvedValue(null) },
    deviceModel: {
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: 'm-lhg', name: 'LHG 5', aliases: ['RBLHG-5nD'], brand: { name: 'MikroTik' } },
        ]),
      create: vi.fn().mockResolvedValue({ id: 'm-new' }),
      findUniqueOrThrow: vi.fn(),
    },
    brand: { findFirst: vi.fn().mockResolvedValue({ id: 'b-mk' }), create: vi.fn() },
    branch: { findUnique: vi.fn().mockResolvedValue({ id: 'branch-lmm', code: 'LMM' }) },
  };
}

describe('AgentService.report', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let devices: { create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  let service: AgentService;

  beforeEach(() => {
    prisma = makePrisma();
    devices = { create: vi.fn().mockResolvedValue(detail()), update: vi.fn().mockResolvedValue(detail()) };
    service = new AgentService(prisma as unknown as PrismaService, devices as unknown as DevicesService);
  });

  it('creates a new device with source AGENT, matching the model by alias', async () => {
    const res = await service.report(
      parse({ serial: 'hd208a1b2c3', firmware: '6.49.10', identity: 'LHG-1', branch: 'lmm' }),
      agent,
    );

    expect(res).toMatchObject({ action: 'created', modelCreated: false });
    expect(res.device).not.toHaveProperty('events');
    expect(devices.create).toHaveBeenCalledWith(
      expect.objectContaining({
        serial: 'HD208A1B2C3',
        mac: MAC,
        modelId: 'm-lhg',
        status: 'RECOVERED',
        firmware: '6.49.10',
        identity: 'LHG-1',
        source: 'AGENT',
        branchId: 'branch-lmm',
      }),
      expect.objectContaining({ userId: null, label: 'agent:Banco LMM' }),
    );
  });

  it('updates (and adds history to) a device whose serial already exists', async () => {
    prisma.device.findUnique.mockResolvedValueOnce({ id: 'dev-1', serial: 'HD208A1B2C3' });

    const res = await service.report(parse({ serial: 'HD208A1B2C3', status: 'DAMAGED' }), agent);

    expect(res.action).toBe('updated');
    expect(devices.create).not.toHaveBeenCalled();
    expect(devices.update).toHaveBeenCalledWith(
      'dev-1',
      expect.objectContaining({ serial: undefined, status: 'DAMAGED', mac: MAC, modelId: 'm-lhg' }),
      expect.objectContaining({ label: 'agent:Banco LMM' }),
    );
  });

  it('registers an unreadable device with a provisional serial built from its MAC', async () => {
    await service.report(parse({ serial: null, status: 'NEEDS_NETINSTALL' }), agent);

    expect(devices.create).toHaveBeenCalledWith(
      expect.objectContaining({ serial: 'SIN-SN-488F5A010203', status: 'NEEDS_NETINSTALL' }),
      expect.anything(),
    );
  });

  it('replaces the provisional serial once the device can be read (after Netinstall)', async () => {
    prisma.device.findUnique
      .mockResolvedValueOnce(null) // real serial: unknown
      .mockResolvedValueOnce({ id: 'dev-9', serial: 'SIN-SN-488F5A010203' }); // provisional

    const res = await service.report(parse({ serial: 'HD208A1B2C3' }), agent);

    expect(res.action).toBe('updated');
    expect(devices.update).toHaveBeenCalledWith(
      'dev-9',
      expect.objectContaining({ serial: 'HD208A1B2C3', status: 'RECOVERED' }),
      expect.anything(),
    );
  });

  it('marks an already known device as needing Netinstall when it can no longer be read', async () => {
    prisma.device.findFirst.mockResolvedValueOnce({ id: 'dev-1', serial: 'HD208A1B2C3' });

    await service.report(parse({ serial: null, status: 'NEEDS_NETINSTALL' }), agent);

    expect(prisma.device.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { mac: MAC } }));
    expect(devices.update).toHaveBeenCalledWith(
      'dev-1',
      expect.objectContaining({ serial: undefined, status: 'NEEDS_NETINSTALL' }),
      expect.anything(),
    );
  });

  it('adds an unknown model to the catalog under MikroTik and notes it in the history', async () => {
    const res = await service.report(parse({ serial: 'X12345', model: 'RBSXTsq5nD' }), agent);

    expect(res.modelCreated).toBe(true);
    expect(prisma.deviceModel.create).toHaveBeenCalledWith({
      data: { brandId: 'b-mk', name: 'RBSXTsq5nD', type: 'ROUTER', aliases: ['RBSXTsq5nD'] },
    });
    expect(devices.create).toHaveBeenCalledWith(
      expect.objectContaining({ modelId: 'm-new', notes: expect.stringContaining('agregado al catálogo') }),
      expect.anything(),
    );
  });

  it('uses the queued detection time for the history', async () => {
    const detectedAt = '2026-12-08T15:30:00.000Z';
    await service.report(parse({ serial: 'X12345', detectedAt }), agent);
    expect(devices.create.mock.calls[0][1].occurredAt).toEqual(new Date(detectedAt));
  });

  it('rejects unknown branches and branches outside the key restriction', async () => {
    prisma.branch.findUnique.mockResolvedValueOnce(null);
    await expect(service.report(parse({ serial: 'X12345', branch: 'XXX' }), agent)).rejects.toThrow(
      BadRequestException,
    );

    await expect(
      service.report(parse({ serial: 'X12345', branch: 'LMM' }), { ...agent, branchId: 'branch-other' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it("falls back to the key's branch when the report has none", async () => {
    await service.report(parse({ serial: 'X12345' }), { ...agent, branchId: 'branch-key' });
    expect(devices.create).toHaveBeenCalledWith(
      expect.objectContaining({ branchId: 'branch-key' }),
      expect.anything(),
    );
  });
});
