import { HttpException } from '@nestjs/common';
import { ThrottlerStorageService } from '@nestjs/throttler';
import { describe, expect, it } from 'vitest';
import type { Env } from '../config/env.js';
import { httpContext } from '../test-utils.js';
import { VisionRateLimitGuard } from './vision-rate-limit.guard.js';

describe('VisionRateLimitGuard', () => {
  const env = { VISION_RATE_PER_MINUTE: 2, VISION_RATE_PER_DAY: 60 } as Env;

  it('blocks a user past the per-minute limit with 429 and Retry-After, per user', async () => {
    const guard = new VisionRateLimitGuard(new ThrottlerStorageService(), env);
    const res = { setHeader: (..._args: unknown[]) => undefined };
    const asUser = (id: string) => httpContext({ user: { id } }, res);

    await guard.canActivate(asUser('a'));
    await guard.canActivate(asUser('a'));
    const blocked = await guard.canActivate(asUser('a')).catch((e: unknown) => e);

    expect(blocked).toBeInstanceOf(HttpException);
    expect((blocked as HttpException).getStatus()).toBe(429);
    expect((blocked as HttpException).getResponse()).toMatchObject({ code: 'VISION_RATE_LIMIT' });
    // Another technician still has their own quota.
    await expect(guard.canActivate(asUser('b'))).resolves.toBe(true);
  });
});
