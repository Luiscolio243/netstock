import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import type { AgentKeyDto, CreateAgentKeyData, CreatedAgentKeyDto } from '@netstock/shared';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const KEY_PREFIX = 'nsk_';

/**
 * Keys are 256 random bits, so a fast SHA-256 is enough to store them safely
 * (argon2 protects low-entropy passwords and would slow down every agent request).
 */
export function hashAgentKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function generateAgentKey(): { key: string; prefix: string; keyHash: string } {
  const key = KEY_PREFIX + randomBytes(32).toString('base64url');
  return { key, prefix: key.slice(0, KEY_PREFIX.length + 6), keyHash: hashAgentKey(key) };
}

const agentKeyInclude = {
  branch: { select: { id: true, name: true, code: true } },
  createdBy: { select: { id: true, name: true } },
} satisfies Prisma.AgentKeyInclude;

type AgentKeyWithRelations = Prisma.AgentKeyGetPayload<{ include: typeof agentKeyInclude }>;

const toDto = (k: AgentKeyWithRelations): AgentKeyDto => ({
  id: k.id,
  name: k.name,
  prefix: k.prefix,
  branch: k.branch,
  createdBy: k.createdBy,
  lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
  revokedAt: k.revokedAt?.toISOString() ?? null,
  createdAt: k.createdAt.toISOString(),
});

@Injectable()
export class AgentKeysService {
  constructor(private readonly prisma: PrismaService) {}

  async findAll(): Promise<AgentKeyDto[]> {
    const keys = await this.prisma.agentKey.findMany({
      include: agentKeyInclude,
      orderBy: [{ revokedAt: { sort: 'desc', nulls: 'first' } }, { createdAt: 'desc' }],
    });
    return keys.map(toDto);
  }

  /** The plain key is only in this response; the database keeps the hash. */
  async create(input: CreateAgentKeyData, createdById: string): Promise<CreatedAgentKeyDto> {
    if (input.branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: input.branchId } });
      if (!branch) throw new BadRequestException('Sucursal inválida');
    }
    const { key, prefix, keyHash } = generateAgentKey();
    const created = await this.prisma.agentKey.create({
      data: { name: input.name, prefix, keyHash, branchId: input.branchId ?? null, createdById },
      include: agentKeyInclude,
    });
    return { ...toDto(created), key };
  }

  /** Revoking is permanent and idempotent; the row stays for the audit trail. */
  async revoke(id: string): Promise<AgentKeyDto> {
    const existing = await this.prisma.agentKey.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('API key no encontrada');
    const key = await this.prisma.agentKey.update({
      where: { id },
      data: { revokedAt: existing.revokedAt ?? new Date() },
      include: agentKeyInclude,
    });
    return toDto(key);
  }
}
