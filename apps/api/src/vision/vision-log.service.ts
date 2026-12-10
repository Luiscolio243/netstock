import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { VisionErrorCode } from './providers/vision-provider.js';

export interface VisionAttemptLog {
  provider: string;
  model: string;
  success: boolean;
  latencyMs: number;
  isFallback: boolean;
  httpStatus?: number;
  errorCode?: VisionErrorCode;
  lowFields?: string[];
  userId: string | null;
}

/** Persists one row per provider call (VisionRequest) for latency and success-rate metrics. */
@Injectable()
export class VisionLogService {
  private readonly logger = new Logger('Vision');

  constructor(private readonly prisma: PrismaService) {}

  /** Never throws: a metrics write must not break the technician's request. */
  async record(attempt: VisionAttemptLog): Promise<void> {
    const status = attempt.success ? 'ok' : `failed:${attempt.errorCode ?? 'UNKNOWN'}`;
    const line =
      `provider=${attempt.provider} model=${attempt.model} ${status} latency=${attempt.latencyMs}ms` +
      ` fallback=${attempt.isFallback}` +
      (attempt.lowFields?.length ? ` low=${attempt.lowFields.join(',')}` : '');
    if (attempt.success) this.logger.log(line);
    else this.logger.warn(line);

    try {
      await this.prisma.visionRequest.create({
        data: {
          provider: attempt.provider,
          model: attempt.model,
          success: attempt.success,
          latencyMs: attempt.latencyMs,
          isFallback: attempt.isFallback,
          httpStatus: attempt.httpStatus ?? null,
          errorCode: attempt.errorCode ?? null,
          lowFields: attempt.lowFields ?? [],
          userId: attempt.userId,
        },
      });
    } catch (err) {
      this.logger.error(`Could not store VisionRequest: ${(err as Error).message}`);
    }
  }
}
