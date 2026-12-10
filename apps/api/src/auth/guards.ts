import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { Role } from '@netstock/shared';
import type { AccessTokenPayload, AuthUser } from './auth.types.js';
import { IS_PUBLIC_KEY, ROLES_KEY } from './decorators.js';

/** Global guard: every route needs a valid Bearer access token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) throw new UnauthorizedException('Sesión no iniciada');

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token);
      req.user = {
        id: payload.sub,
        username: payload.username,
        name: payload.name,
        role: payload.role,
        branchId: payload.branchId,
      };
      return true;
    } catch {
      throw new UnauthorizedException('Sesión expirada');
    }
  }
}

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard: enforces @Roles() when present.
 * VIEWER (the public demo account) may read everything an ADMIN can read, and nothing else:
 * any other method is refused before reaching the controller.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{ user?: AuthUser; method: string }>();
    const user = req.user;
    const isRead = READ_METHODS.has(req.method);
    if (user?.role === 'VIEWER' && !isRead) {
      throw new ForbiddenException({
        statusCode: 403,
        code: 'READ_ONLY',
        message: 'Cuenta demo de solo lectura: no se pueden guardar cambios',
      });
    }

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles?.length) return true;
    const allowed =
      !!user && (roles.includes(user.role) || (user.role === 'VIEWER' && isRead && roles.includes('ADMIN')));
    if (!allowed) throw new ForbiddenException('No tienes permiso para esta acción');
    return true;
  }
}
