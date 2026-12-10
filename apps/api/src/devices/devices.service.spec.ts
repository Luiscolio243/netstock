import { ConflictException, NotFoundException, UnsupportedMediaTypeException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { DevicesService, diffTracked, type Actor } from './devices.service.js';

const actor: Actor = { userId: 'user-1', branchId: 'branch-1' };

const baseDevice = {
  id: 'dev-1',
  serial: 'HCE081234ABC',
  mac: null,
  gponSn: null,
  extraIds: null,
  modelId: 'model-1',
  status: 'DAMAGED',
  notes: null,
  photoKey: null,
  source: 'BARCODE',
  branchId: 'branch-1',
  createdById: 'user-1',
  createdAt: new Date('2026-12-01T10:00:00Z'),
  updatedAt: new Date('2026-12-01T10:00:00Z'),
  model: { id: 'model-1', name: 'LHG 5', type: 'ROUTER', brand: { id: 'brand-1', name: 'MikroTik' } },
  branch: { id: 'branch-1', name: 'Los Mochis', code: 'LMM' },
  createdBy: { id: 'user-1', name: 'Colio' },
};

function makePrisma() {
  return {
    device: {
      findUnique: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'dev-1' }),
      update: vi.fn().mockResolvedValue({ id: 'dev-1' }),
      delete: vi.fn(),
      count: vi.fn(),
    },
    deviceModel: {
      findUnique: vi.fn().mockResolvedValue({ active: true, brand: { active: true } }),
    },
    deviceEvent: { findMany: vi.fn().mockResolvedValue([]) },
    branch: { findUnique: vi.fn(), findFirst: vi.fn() },
    $transaction: vi.fn(),
  };
}

describe('DevicesService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let storage: {
    put: ReturnType<typeof vi.fn>;
    get: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
  };
  let service: DevicesService;

  beforeEach(() => {
    prisma = makePrisma();
    storage = { put: vi.fn(), get: vi.fn(), delete: vi.fn() };
    service = new DevicesService(prisma as unknown as PrismaService, storage as unknown as StorageService);
  });

  describe('create', () => {
    const input = {
      serial: 'HCE081234ABC',
      modelId: 'model-1',
      status: 'DAMAGED' as const,
      source: 'BARCODE' as const,
    };

    it('creates the device with a CREATED event in the user branch', async () => {
      prisma.device.findUnique
        .mockResolvedValueOnce(null) // serial is free
        .mockResolvedValueOnce(baseDevice); // findOne after create

      const result = await service.create(input, actor);

      const data = prisma.device.create.mock.calls[0][0].data;
      expect(data.branchId).toBe('branch-1');
      expect(data.createdById).toBe('user-1');
      expect(data.events.create).toMatchObject({
        type: 'CREATED',
        toStatus: 'DAMAGED',
        actorUserId: 'user-1',
      });
      expect(result.serial).toBe('HCE081234ABC');
    });

    it('rejects a duplicated serial with 409 DEVICE_EXISTS and the existing device', async () => {
      prisma.device.findUnique.mockResolvedValueOnce({
        ...baseDevice,
        id: 'existing-id',
        status: 'RECOVERED',
      });

      const error = await service.create(input, actor).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(ConflictException);
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'DEVICE_EXISTS',
        deviceId: 'existing-id',
        device: {
          id: 'existing-id',
          serial: 'HCE081234ABC',
          status: 'RECOVERED',
          branch: { name: 'Los Mochis' },
        },
      });
      expect(prisma.device.create).not.toHaveBeenCalled();
    });

    it('rejects an inactive model', async () => {
      prisma.deviceModel.findUnique.mockResolvedValueOnce({ active: false, brand: { active: true } });
      await expect(service.create(input, actor)).rejects.toThrow('desactivados');
    });

    it('falls back to the first active branch when the user has none', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(baseDevice);
      prisma.branch.findFirst.mockResolvedValueOnce({ id: 'branch-default' });

      await service.create(input, { userId: 'user-2', branchId: null });

      expect(prisma.device.create.mock.calls[0][0].data.branchId).toBe('branch-default');
    });
  });

  describe('update', () => {
    it('records a STATUS_CHANGED event with from/to when the status moves', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(baseDevice).mockResolvedValueOnce(baseDevice);

      await service.update('dev-1', { status: 'RECOVERED', eventNote: 'Netinstall OK' }, actor);

      const data = prisma.device.update.mock.calls[0][0].data;
      expect(data.status).toBe('RECOVERED');
      expect(data.events.create).toMatchObject({
        type: 'STATUS_CHANGED',
        fromStatus: 'DAMAGED',
        toStatus: 'RECOVERED',
        notes: 'Netinstall OK',
      });
    });

    it('keeps a device in its current branch even if that branch was deactivated', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(baseDevice).mockResolvedValueOnce(baseDevice);

      await service.update('dev-1', { branchId: baseDevice.branchId, notes: 'Revisado' }, actor);

      expect(prisma.branch.findUnique).not.toHaveBeenCalled();
      expect(prisma.device.update).toHaveBeenCalled();
    });

    it('rejects moving a device to a deactivated branch', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(baseDevice);
      prisma.branch.findUnique.mockResolvedValueOnce({ id: 'branch-2', name: 'Topolobampo', active: false });

      await expect(service.update('dev-1', { branchId: 'branch-2' }, actor)).rejects.toThrow('desactivada');
      expect(prisma.device.update).not.toHaveBeenCalled();
    });

    it('records an UPDATED event with a field diff when only data changes', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(baseDevice).mockResolvedValueOnce(baseDevice);

      await service.update('dev-1', { mac: 'AA:BB:CC:DD:EE:FF' }, actor);

      const event = prisma.device.update.mock.calls[0][0].data.events.create;
      expect(event.type).toBe('UPDATED');
      expect(event.changes).toEqual({ mac: [null, 'AA:BB:CC:DD:EE:FF'] });
    });

    it('records a RESCANNED event when nothing changed', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(baseDevice).mockResolvedValueOnce(baseDevice);

      await service.update('dev-1', { status: 'DAMAGED' }, actor);

      const data = prisma.device.update.mock.calls[0][0].data;
      expect(data.status).toBeUndefined();
      expect(data.events.create.type).toBe('RESCANNED');
    });

    it('throws 404 for an unknown device', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(null);
      await expect(service.update('nope', { status: 'E_WASTE' }, actor)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('lookupBySerial', () => {
    it('returns 404 DEVICE_NOT_FOUND for a new serial', async () => {
      prisma.device.findUnique.mockResolvedValueOnce(null);
      const error = await service.lookupBySerial('NEW123').catch((e: unknown) => e);
      expect((error as NotFoundException).getResponse()).toMatchObject({ code: 'DEVICE_NOT_FOUND' });
    });

    it('warns when another device shares the same MAC', async () => {
      prisma.device.findUnique.mockResolvedValueOnce({ ...baseDevice, mac: 'AA:BB:CC:DD:EE:FF' });
      prisma.device.findMany.mockResolvedValueOnce([{ serial: 'OTHER001' }]);

      const result = await service.lookupBySerial('HCE081234ABC');

      expect(result.warnings).toEqual(['La MAC AA:BB:CC:DD:EE:FF también aparece en: OTHER001']);
    });
  });

  describe('setPhoto', () => {
    it('rejects files that are not real images even with an image mimetype', async () => {
      const fake = { buffer: Buffer.from('definitely not an image'), mimetype: 'image/jpeg' };
      await expect(service.setPhoto('dev-1', fake, actor)).rejects.toBeInstanceOf(
        UnsupportedMediaTypeException,
      );
      expect(storage.put).not.toHaveBeenCalled();
    });
  });
});

describe('diffTracked', () => {
  it('ignores undefined fields and unchanged values', () => {
    const current = {
      serial: 'A',
      mac: null,
      gponSn: null,
      extraIds: null,
      modelId: 'm',
      notes: 'x',
      firmware: null,
      identity: null,
      branchId: 'b',
    };
    expect(diffTracked(current, { serial: 'A', notes: undefined })).toEqual({});
    expect(diffTracked(current, { notes: null })).toEqual({ notes: ['x', null] });
    expect(diffTracked(current, { extraIds: { 'Device ID': '123' } })).toEqual({
      extraIds: [null, { 'Device ID': '123' }],
    });
  });
});
