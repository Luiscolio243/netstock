import { Controller, Get, Req, ServiceUnavailableException } from '@nestjs/common';
import type { Request } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators.js';
import { PrismaService } from '../prisma/prisma.service.js';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Liveness only: answers without touching the database. Used by Render's health check and the
   * keep-alive ping, so they keep the API warm without stopping Neon from scaling to zero.
   */
  @Public()
  @SkipThrottle()
  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  /** Readiness (API + database). Used by the Docker healthcheck. */
  @Public()
  @SkipThrottle()
  @Get()
  async check(): Promise<{ status: 'ok'; db: 'up' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', db: 'up' };
    } catch {
      throw new ServiceUnavailableException({ statusCode: 503, message: 'Base de datos no disponible' });
    }
  }

  /** TEMPORARY: inspect the proxy chain on the host to tune TRUST_PROXY. Remove after use. */
  @Public()
  @SkipThrottle()
  @Get('proxy-debug')
  proxyDebug(@Req() req: Request) {
    return {
      ip: req.ip,
      ips: req.ips,
      remote: req.socket.remoteAddress,
      xff: req.headers['x-forwarded-for'] ?? null,
      xRealIp: req.headers['x-real-ip'] ?? null,
      cfConnectingIp: req.headers['cf-connecting-ip'] ?? null,
      trueClientIp: req.headers['true-client-ip'] ?? null,
      xVercelForwardedFor: req.headers['x-vercel-forwarded-for'] ?? null,
    };
  }
}
