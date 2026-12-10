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

const WINDOW_MS = 60_000;
/** Per account, on top of the 5/min per-IP limit: a few clients behind one NAT still fit. */
export const LOGIN_ATTEMPTS_PER_USERNAME = 10;

/**
 * Limits login attempts per username, whatever IP they come from. The per-IP throttler relies on
 * X-Forwarded-For, which a client calling the API host directly (instead of through the web proxy)
 * can forge; this limit still stops password guessing against one account.
 */
@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  constructor(@Inject(ThrottlerStorage) private readonly storage: ThrottlerStorage) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const body = http.getRequest<Request>().body as { username?: unknown } | undefined;
    // Guards run before validation: normalize like the login lookup and cap the key length.
    if (typeof body?.username !== 'string') return true;
    const username = body.username.trim().toLowerCase().slice(0, 64);
    if (!username) return true;

    const record = await this.storage.increment(
      `login-user:${username}`,
      WINDOW_MS,
      LOGIN_ATTEMPTS_PER_USERNAME,
      WINDOW_MS,
      'login-user',
    );
    if (record.isBlocked) {
      http.getResponse<Response>().setHeader('Retry-After', String(record.timeToBlockExpire));
      throw new HttpException(
        {
          statusCode: 429,
          code: 'LOGIN_RATE_LIMIT',
          message: 'Demasiados intentos con este usuario. Espera un minuto.',
          retryAfterSeconds: record.timeToBlockExpire,
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
