import { HttpException } from '@nestjs/common';
import { ThrottlerStorageService } from '@nestjs/throttler';
import { describe, expect, it } from 'vitest';
import { httpContext } from '../test-utils.js';
import { LOGIN_ATTEMPTS_PER_USERNAME, LoginRateLimitGuard } from './login-rate-limit.guard.js';

describe('LoginRateLimitGuard', () => {
  const attempt = (guard: LoginRateLimitGuard, username: unknown) =>
    guard.canActivate(httpContext({ body: { username, password: 'x' } }));

  it('blocks an account past the limit with 429, whatever the casing, and leaves other accounts alone', async () => {
    const guard = new LoginRateLimitGuard(new ThrottlerStorageService());
    for (let i = 0; i < LOGIN_ATTEMPTS_PER_USERNAME; i++) {
      await attempt(guard, i % 2 ? 'Admin ' : 'admin');
    }
    const blocked = await attempt(guard, 'ADMIN').catch((e: unknown) => e);

    expect(blocked).toBeInstanceOf(HttpException);
    expect((blocked as HttpException).getStatus()).toBe(429);
    expect((blocked as HttpException).getResponse()).toMatchObject({ code: 'LOGIN_RATE_LIMIT' });
    await expect(attempt(guard, 'demo')).resolves.toBe(true);
  });

  it('lets malformed bodies through to validation', async () => {
    const guard = new LoginRateLimitGuard(new ThrottlerStorageService());
    await expect(attempt(guard, undefined)).resolves.toBe(true);
    await expect(attempt(guard, 42)).resolves.toBe(true);
    await expect(attempt(guard, '   ')).resolves.toBe(true);
  });
});
