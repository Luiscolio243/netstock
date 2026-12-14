import { BadRequestException, ConflictException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../auth/auth.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { UsersService } from './users.service.js';

const admin: AuthUser = { id: 'admin', username: 'colio', name: 'Colio', role: 'ADMIN', branchId: 'b1' };
const dbUser = (overrides: Record<string, unknown> = {}) => ({
  id: 'tech',
  username: 'bany',
  name: 'Bany',
  role: 'TECHNICIAN',
  active: true,
  branchId: 'b1',
  branch: null,
  lastLoginAt: null,
  passwordHash: 'argon2-hash',
  createdAt: new Date('2026-12-01T00:00:00Z'),
  ...overrides,
});

describe('UsersService', () => {
  const prisma = {
    user: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    branch: { findFirst: vi.fn().mockResolvedValue({ id: 'b1' }) },
  };
  const auth = { revokeAllSessions: vi.fn() };
  const service = new UsersService(prisma as unknown as PrismaService, auth as unknown as AuthService);

  beforeEach(() => vi.clearAllMocks());

  it('creates a technician with a hashed password and never returns the hash', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockImplementation(async ({ data }) => dbUser({ passwordHash: data.passwordHash }));

    const user = await service.create({
      username: 'bany',
      name: 'Bany',
      password: 'secreta-123',
      role: 'TECHNICIAN',
    });

    const stored = prisma.user.create.mock.calls[0]![0].data.passwordHash as string;
    expect(stored).toMatch(/^\$argon2id\$/);
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('rejects a repeated username', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser());
    await expect(
      service.create({ username: 'bany', name: 'Bany', password: 'secreta-123', role: 'TECHNICIAN' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('deactivating a user ends all their sessions', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser());
    prisma.user.update.mockResolvedValue(dbUser({ active: false }));

    const user = await service.update('tech', { active: false }, admin);

    expect(user.active).toBe(false);
    expect(auth.revokeAllSessions).toHaveBeenCalledWith('tech');
  });

  it('does not let an admin deactivate or demote themselves', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser({ id: 'admin', role: 'ADMIN' }));
    await expect(service.update('admin', { active: false }, admin)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.update('admin', { role: 'TECHNICIAN' }, admin)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('deletes an account created by mistake, with no devices and no history', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser({ _count: { devices: 0, events: 0 } }));

    await service.remove('tech', admin);

    expect(prisma.user.delete).toHaveBeenCalledWith({ where: { id: 'tech' } });
  });

  it('keeps an account that registered devices or appears in a history (409 IN_USE)', async () => {
    prisma.user.findUnique.mockResolvedValue(dbUser({ _count: { devices: 3, events: 5 } }));

    const error = await service.remove('tech', admin).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'IN_USE',
      message:
        'El usuario tiene 3 equipos y 5 movimientos en el historial: desactívalo para que el historial conserve su nombre',
    });
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });

  it('does not let an admin delete their own account', async () => {
    await expect(service.remove('admin', admin)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.user.delete).not.toHaveBeenCalled();
  });
});
