import { BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AgentKeysService, generateAgentKey, hashAgentKey } from './agent-keys.service.js';

const row = (overrides: Record<string, unknown> = {}) => ({
  id: 'k1',
  name: 'Banco LMM',
  prefix: 'nsk_abcdef',
  branch: null,
  createdBy: { id: 'u1', name: 'Colio' },
  lastUsedAt: null,
  revokedAt: null,
  createdAt: new Date('2026-12-01T00:00:00Z'),
  ...overrides,
});

describe('generateAgentKey', () => {
  it('creates a high-entropy key and stores only its SHA-256', () => {
    const { key, prefix, keyHash } = generateAgentKey();
    expect(key).toMatch(/^nsk_[A-Za-z0-9_-]{43}$/);
    expect(prefix).toBe(key.slice(0, 10));
    expect(keyHash).toBe(hashAgentKey(key));
    expect(keyHash).not.toContain(key.slice(4));
    expect(generateAgentKey().key).not.toBe(key);
  });
});

describe('AgentKeysService', () => {
  const prisma = {
    agentKey: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    branch: { findUnique: vi.fn() },
  };
  const service = new AgentKeysService(prisma as unknown as PrismaService);

  beforeEach(() => vi.clearAllMocks());

  it('returns the plain key once and persists the hash', async () => {
    prisma.agentKey.create.mockImplementation(async ({ data }) => row({ prefix: data.prefix }));

    const created = await service.create({ name: 'Banco LMM', branchId: null }, 'u1');

    const data = prisma.agentKey.create.mock.calls[0]![0].data;
    expect(data.keyHash).toBe(hashAgentKey(created.key));
    expect(data).not.toHaveProperty('key');
    expect(created.prefix).toBe(created.key.slice(0, 10));
  });

  it('rejects an unknown branch', async () => {
    prisma.branch.findUnique.mockResolvedValue(null);
    await expect(service.create({ name: 'X', branchId: 'nope' }, 'u1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('revokes idempotently, keeping the first revocation date', async () => {
    const first = new Date('2026-12-05T00:00:00Z');
    prisma.agentKey.findUnique.mockResolvedValue(row({ revokedAt: first }));
    prisma.agentKey.update.mockImplementation(async ({ data }) => row({ revokedAt: data.revokedAt }));

    const dto = await service.revoke('k1');

    expect(dto.revokedAt).toBe(first.toISOString());
  });

  it('404s on an unknown key', async () => {
    prisma.agentKey.findUnique.mockResolvedValue(null);
    await expect(service.revoke('nope')).rejects.toBeInstanceOf(NotFoundException);
  });
});
