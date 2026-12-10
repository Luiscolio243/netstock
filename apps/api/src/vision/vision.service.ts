import { Inject, Injectable, ServiceUnavailableException } from '@nestjs/common';
import {
  parseVisionResponse,
  VISION_FIELDS,
  VISION_PROMPT,
  VisionParseError,
  type VisionFields,
  type VisionProviderName,
} from '@netstock/shared';
import { VisionLogService } from './vision-log.service.js';
import { VisionProviderError, type VisionImage, type VisionProvider } from './providers/vision-provider.js';

/** Primary provider plus an optional fallback, chosen with VISION_PROVIDER / VISION_FALLBACK_PROVIDER. */
export interface VisionChain {
  primary: VisionProvider;
  fallback: VisionProvider | null;
  timeoutMs: number;
}
export const VISION_CHAIN = Symbol('VISION_CHAIN');

export interface VisionResult {
  fields: VisionFields;
  provider: VisionProviderName;
  model: string;
  latencyMs: number;
  fallbackUsed: boolean;
}

@Injectable()
export class VisionService {
  constructor(
    @Inject(VISION_CHAIN) private readonly chain: VisionChain,
    private readonly log: VisionLogService,
  ) {}

  /** Providers that have an API key, in the order they are tried. */
  get availableProviders(): VisionProviderName[] {
    return this.attempts()
      .filter((p) => p.configured)
      .map((p) => p.name);
  }

  /**
   * Tries the primary provider and, if it fails for any reason (429, 5xx, timeout, unreadable answer),
   * the fallback. Every attempt is logged with its latency.
   */
  async extract(image: VisionImage, userId: string | null): Promise<VisionResult> {
    const providers = this.attempts().filter((p) => p.configured);
    if (!providers.length) {
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: 'VISION_DISABLED',
        message: 'La lectura con IA no está configurada (falta la API key en el servidor)',
      });
    }

    const failures: VisionProviderError[] = [];
    for (const provider of providers) {
      const isFallback = provider !== this.chain.primary;
      const started = performance.now();
      try {
        const text = await provider.extract(image, VISION_PROMPT, AbortSignal.timeout(this.chain.timeoutMs));
        const fields = parseVisionResponse(text);
        const latencyMs = Math.round(performance.now() - started);
        await this.log.record({
          provider: provider.name,
          model: provider.model,
          success: true,
          latencyMs,
          isFallback,
          lowFields: VISION_FIELDS.filter((f) => fields[f].confidence === 'low'),
          userId,
        });
        return {
          fields,
          provider: provider.name,
          model: provider.model,
          latencyMs,
          fallbackUsed: isFallback,
        };
      } catch (err) {
        const error = toProviderError(err);
        failures.push(error);
        await this.log.record({
          provider: provider.name,
          model: provider.model,
          success: false,
          latencyMs: Math.round(performance.now() - started),
          isFallback,
          httpStatus: error.httpStatus,
          errorCode: error.code,
          userId,
        });
      }
    }

    const allRateLimited = failures.every((f) => f.code === 'RATE_LIMITED');
    throw new ServiceUnavailableException({
      statusCode: 503,
      code: 'VISION_UNAVAILABLE',
      message: allRateLimited
        ? 'La IA alcanzó su límite gratuito. Intenta en un minuto o escribe el S/N a mano.'
        : 'No se pudo leer la etiqueta con IA. Intenta otra foto o escribe el S/N a mano.',
    });
  }

  private attempts(): VisionProvider[] {
    const { primary, fallback } = this.chain;
    return fallback && fallback.name !== primary.name ? [primary, fallback] : [primary];
  }
}

function toProviderError(err: unknown): VisionProviderError {
  if (err instanceof VisionProviderError) return err;
  if (err instanceof VisionParseError) return new VisionProviderError('BAD_RESPONSE', err.message);
  const name = (err as { name?: string } | null)?.name;
  if (name === 'TimeoutError' || name === 'AbortError') {
    return new VisionProviderError('TIMEOUT', 'El proveedor tardó demasiado');
  }
  return new VisionProviderError('NETWORK', (err as Error)?.message ?? 'Error desconocido');
}
