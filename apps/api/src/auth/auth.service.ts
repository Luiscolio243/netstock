import { Inject, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import type { AuthResponse, LoginInput } from '@netstock/shared';
import { ENV, type Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { toUserDto } from '../users/user.mapper.js';
import type { Branch, User } from '../generated/prisma/client.js';
import type { AccessTokenPayload } from './auth.types.js';
import { hashPassword, verifyPassword } from './password.js';

export interface IssuedSession extends AuthResponse {
  refreshToken: string;
  refreshExpiresAt: Date;
}

const REUSE_GRACE_MS = 10_000;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  /** Verified against when the username does not exist, so response time does not reveal valid usernames. */
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async login({ username, password }: LoginInput): Promise<IssuedSession> {
    const user = await this.prisma.user.findUnique({ where: { username }, include: { branch: true } });
    if (!user) {
      this.dummyHash ??= hashPassword('not-a-real-password');
      await verifyPassword(await this.dummyHash, password);
      throw new UnauthorizedException('Usuario o contraseña incorrectos');
    }
    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid || !user.active) throw new UnauthorizedException('Usuario o contraseña incorrectos');

    return this.issueSession(user);
  }

  /**
   * Rotates the refresh token. A revoked token being reused means it was stolen (or the old tab raced),
   * so every session of that user is revoked as a precaution.
   */
  async refresh(rawToken: string | undefined): Promise<IssuedSession> {
    if (!rawToken) throw new UnauthorizedException('Sesión expirada');
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { user: { include: { branch: true } } },
    });
    if (!stored) throw new UnauthorizedException('Sesión expirada');

    if (stored.revokedAt) {
      // Two tabs refreshing at the same instant: the loser presents a token rotated a moment ago.
      // Treat that as a benign race instead of an attack.
      const justRotated = Date.now() - stored.revokedAt.getTime() < REUSE_GRACE_MS;
      if (justRotated && stored.expiresAt > new Date() && stored.user.active) {
        return this.issueSession(stored.user);
      }
      this.logger.warn(`Reused refresh token for user ${stored.userId}; revoking all sessions`);
      await this.revokeAllSessions(stored.userId);
      throw new UnauthorizedException('Sesión expirada');
    }
    if (stored.expiresAt < new Date() || !stored.user.active) {
      throw new UnauthorizedException('Sesión expirada');
    }

    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    return this.issueSession(stored.user);
  }

  async logout(rawToken: string | undefined): Promise<void> {
    if (!rawToken) return;
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: sha256(rawToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async revokeAllSessions(userId: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  private async issueSession(user: User & { branch: Branch | null }) {
    const payload: AccessTokenPayload = {
      sub: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      branchId: user.branchId,
    };
    const accessToken = await this.jwt.signAsync(payload);

    const refreshToken = randomBytes(48).toString('base64url');
    const refreshExpiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
    const lastLoginAt = new Date();
    await this.prisma.$transaction([
      this.prisma.refreshToken.create({
        data: { userId: user.id, tokenHash: sha256(refreshToken), expiresAt: refreshExpiresAt },
      }),
      // "Último acceso" in the admin list: a login or a session refresh (every ~15 min of use).
      this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt } }),
    ]);

    return { accessToken, user: toUserDto({ ...user, lastLoginAt }), refreshToken, refreshExpiresAt };
  }
}
