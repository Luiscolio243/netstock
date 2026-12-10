import { UnauthorizedException } from '@nestjs/common';
import type { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { hashPassword } from './password.js';

const env = { REFRESH_TOKEN_TTL_DAYS: 7 } as Env;
const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
let passwordHash: string;

const user = (overrides: Record<string, unknown> = {}) => ({
  id: 'u1',
  username: 'tecnico',
  name: 'Técnico',
  role: 'TECHNICIAN',
  active: true,
  branchId: 'b1',
  branch: null,
  lastLoginAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  passwordHash,
  ...overrides,
});

function makePrisma() {
  return {
    user: { findUnique: vi.fn(), update: vi.fn((args: unknown) => args) },
    refreshToken: {
      findUnique: vi.fn(),
      create: vi.fn((args: unknown) => args),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    $transaction: vi.fn(async (ops: unknown[]) => ops),
  };
}

describe('AuthService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let service: AuthService;

  beforeAll(async () => {
    passwordHash = await hashPassword('correcta-123');
  });

  beforeEach(() => {
    prisma = makePrisma();
    const jwt = { signAsync: vi.fn().mockResolvedValue('access.jwt') } as unknown as JwtService;
    service = new AuthService(prisma as unknown as PrismaService, jwt, env);
  });

  it('logs in an active user and records the last access', async () => {
    prisma.user.findUnique.mockResolvedValue(user());

    const session = await service.login({ username: 'tecnico', password: 'correcta-123' });

    expect(session.accessToken).toBe('access.jwt');
    expect(session.user.lastLoginAt).not.toBeNull();
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { lastLoginAt: expect.any(Date) },
    });
  });

  it('rejects a deactivated user even with the right password', async () => {
    prisma.user.findUnique.mockResolvedValue(user({ active: false }));

    await expect(service.login({ username: 'tecnico', password: 'correcta-123' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });

  it('does not refresh the session of a deactivated user', async () => {
    prisma.refreshToken.findUnique.mockResolvedValue({
      id: 'rt1',
      userId: 'u1',
      tokenHash: sha256('raw'),
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: user({ active: false }),
    });

    await expect(service.refresh('raw')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.refreshToken.create).not.toHaveBeenCalled();
  });
});
