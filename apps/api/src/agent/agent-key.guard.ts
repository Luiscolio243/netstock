import {
  createParamDecorator,
  Injectable,
  Logger,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service.js';
import { hashAgentKey } from './agent-keys.service.js';

export const AGENT_KEY_HEADER = 'x-agent-key';

/** The agent behind a valid X-Agent-Key. */
export interface AgentPrincipal {
  keyId: string;
  name: string;
  /** Set when the key is restricted to one branch. */
  branchId: string | null;
}

const LAST_USED_RESOLUTION_MS = 60_000;

/**
 * Authenticates the MikroTik agent with its API key. Agent routes are @Public() for the user JWT guard
 * and use this guard instead, so a user token cannot call them and an agent key cannot call user routes.
 */
@Injectable()
export class AgentKeyGuard implements CanActivate {
  private readonly logger = new Logger('AgentAuth');

  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { agent?: AgentPrincipal }>();
    const key = req.header(AGENT_KEY_HEADER)?.trim();
    if (!key)
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AGENT_KEY_MISSING',
        message: 'Falta X-Agent-Key',
      });

    const record = await this.prisma.agentKey.findUnique({ where: { keyHash: hashAgentKey(key) } });
    if (!record || record.revokedAt) {
      throw new UnauthorizedException({
        statusCode: 401,
        code: 'AGENT_KEY_INVALID',
        message: 'API key inválida o revocada',
      });
    }

    // Avoid a write per request: last use with one-minute resolution is plenty for the admin list.
    if (!record.lastUsedAt || Date.now() - record.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
      this.prisma.agentKey
        .update({ where: { id: record.id }, data: { lastUsedAt: new Date() } })
        .catch((err: Error) => this.logger.warn(`Could not update lastUsedAt: ${err.message}`));
    }

    req.agent = { keyId: record.id, name: record.name, branchId: record.branchId };
    return true;
  }
}

export const CurrentAgent = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AgentPrincipal =>
    ctx.switchToHttp().getRequest<{ agent: AgentPrincipal }>().agent,
);
