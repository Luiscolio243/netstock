import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../prisma/prisma.service.js';
import { AgentKeyGuard } from './agent-key.guard.js';
import { generateAgentKey, hashAgentKey } from './agent-keys.service.js';

function context(headers: Record<string, string>) {
  const req: Record<string, unknown> = { header: (name: string) => headers[name.toLowerCase()] };
  const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
  return { ctx, req };
}

function guardWith(record: Record<string, unknown> | null) {
  const prisma = {
    agentKey: { findUnique: vi.fn().mockResolvedValue(record), update: vi.fn().mockResolvedValue({}) },
  };
  return { guard: new AgentKeyGuard(prisma as unknown as PrismaService), prisma };
}

describe('AgentKeyGuard', () => {
  const { key, keyHash, prefix } = generateAgentKey();

  it('generates high-entropy keys and stores only their hash', () => {
    expect(key).toMatch(/^nsk_[A-Za-z0-9_-]{43}$/);
    expect(keyHash).toBe(hashAgentKey(key));
    expect(keyHash).not.toContain(key.slice(4));
    expect(key.startsWith(prefix)).toBe(true);
  });

  it('accepts a valid key and exposes the agent', async () => {
    const { guard, prisma } = guardWith({
      id: 'k1',
      name: 'Banco',
      branchId: 'b1',
      revokedAt: null,
      lastUsedAt: null,
    });
    const { ctx, req } = context({ 'x-agent-key': key });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);

    expect(prisma.agentKey.findUnique).toHaveBeenCalledWith({ where: { keyHash } });
    expect(req.agent).toEqual({ keyId: 'k1', name: 'Banco', branchId: 'b1' });
    expect(prisma.agentKey.update).toHaveBeenCalled();
  });

  it('does not write lastUsedAt on every request', async () => {
    const { guard, prisma } = guardWith({
      id: 'k1',
      name: 'Banco',
      branchId: null,
      revokedAt: null,
      lastUsedAt: new Date(),
    });
    await guard.canActivate(context({ 'x-agent-key': key }).ctx);
    expect(prisma.agentKey.update).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing header', {}, null, 'AGENT_KEY_MISSING'],
    ['an unknown key', { 'x-agent-key': 'nsk_wrong' }, null, 'AGENT_KEY_INVALID'],
    [
      'a revoked key',
      { 'x-agent-key': key },
      { id: 'k1', name: 'Banco', branchId: null, revokedAt: new Date(), lastUsedAt: null },
      'AGENT_KEY_INVALID',
    ],
  ])('rejects %s', async (_label, headers, record, code) => {
    const { guard } = guardWith(record);
    const error = await guard.canActivate(context(headers).ctx).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnauthorizedException);
    expect((error as UnauthorizedException).getResponse()).toMatchObject({ code });
  });
});
