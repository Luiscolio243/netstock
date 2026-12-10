import {
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import type { AuthUser } from '../auth/auth.types.js';
import { ENV, type Env } from '../config/env.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/**
 * Per-user limit for AI reads, so one technician (or a stuck retry loop) cannot burn the free quota.
 * Runs as a controller guard, after the global JWT guard, so req.user is already set.
 */
@Injectable()
export class VisionRateLimitGuard implements CanActivate {
  private readonly windows: Array<{ name: string; ttl: number; limit: number; label: string }>;

  constructor(
    @Inject(ThrottlerStorage) private readonly storage: ThrottlerStorage,
    @Inject(ENV) env: Env,
  ) {
    this.windows = [
      { name: 'vision-minute', ttl: MINUTE, limit: env.VISION_RATE_PER_MINUTE, label: 'por minuto' },
      { name: 'vision-day', ttl: DAY, limit: env.VISION_RATE_PER_DAY, label: 'por día' },
    ];
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { user?: AuthUser }>();
    const tracker = req.user?.id ? `user:${req.user.id}` : `ip:${req.ip}`;

    for (const w of this.windows) {
      const record = await this.storage.increment(`${w.name}:${tracker}`, w.ttl, w.limit, w.ttl, w.name);
      if (record.isBlocked) {
        http.getResponse<Response>().setHeader('Retry-After', String(record.timeToBlockExpire));
        throw new HttpException(
          {
            statusCode: 429,
            code: 'VISION_RATE_LIMIT',
            message: `Llegaste al límite de lecturas con IA (${w.limit} ${w.label}). Escribe el S/N a mano o intenta más tarde.`,
            retryAfterSeconds: record.timeToBlockExpire,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    }
    return true;
  }
}
