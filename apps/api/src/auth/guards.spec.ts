import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import { describe, expect, it, vi } from 'vitest';
import { httpContext } from '../test-utils.js';
import type { AuthUser } from './auth.types.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';
import { JwtAuthGuard, RolesGuard } from './guards.js';

const reflectorWith = (meta: Record<string, unknown>) =>
  ({ getAllAndOverride: vi.fn((key: string) => meta[key]) }) as unknown as Reflector;

const user = (role: AuthUser['role']): AuthUser => ({
  id: 'u1',
  username: 'u',
  name: 'U',
  role,
  branchId: null,
});

describe('JwtAuthGuard', () => {
  const jwt = {
    verifyAsync: vi.fn(async (token: string) => {
      if (token !== 'good') throw new Error('bad');
      return { sub: 'u1', username: 'colio', name: 'Colio', role: 'ADMIN', branchId: 'b1' };
    }),
  } as unknown as JwtService;

  it('lets public routes through without a token', async () => {
    const guard = new JwtAuthGuard(jwt, reflectorWith({ [IS_PUBLIC_KEY]: true }));
    await expect(guard.canActivate(httpContext({ headers: {} }))).resolves.toBe(true);
  });

  it('rejects a missing or invalid token', async () => {
    const guard = new JwtAuthGuard(jwt, reflectorWith({}));
    await expect(guard.canActivate(httpContext({ headers: {} }))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      guard.canActivate(httpContext({ headers: { authorization: 'Bearer forged' } })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('sets req.user from a valid token', async () => {
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer good' } };
    await new JwtAuthGuard(jwt, reflectorWith({})).canActivate(httpContext(req));
    expect(req.user).toMatchObject({ id: 'u1', role: 'ADMIN', branchId: 'b1' });
  });
});

describe('RolesGuard', () => {
  const adminOnly = new RolesGuard(reflectorWith({ [ROLES_KEY]: ['ADMIN'] }));
  const open = new RolesGuard(reflectorWith({}));
  const ctx = (role: AuthUser['role'], method = 'GET') => httpContext({ user: user(role), method });

  it('allows an ADMIN and blocks a TECHNICIAN on admin routes', () => {
    expect(adminOnly.canActivate(ctx('ADMIN', 'POST'))).toBe(true);
    expect(() => adminOnly.canActivate(ctx('TECHNICIAN'))).toThrow(ForbiddenException);
    expect(() => adminOnly.canActivate(ctx('TECHNICIAN', 'DELETE'))).toThrow(ForbiddenException);
  });

  it('lets any role through routes without @Roles', () => {
    expect(open.canActivate(ctx('TECHNICIAN', 'POST'))).toBe(true);
  });

  it('lets the read-only demo account read admin data but never write', () => {
    expect(adminOnly.canActivate(ctx('VIEWER', 'GET'))).toBe(true);
    expect(() => adminOnly.canActivate(ctx('VIEWER', 'POST'))).toThrow(ForbiddenException);
    try {
      open.canActivate(ctx('VIEWER', 'PATCH'));
      expect.unreachable();
    } catch (err) {
      expect((err as ForbiddenException).getResponse()).toMatchObject({ code: 'READ_ONLY' });
    }
  });
});
