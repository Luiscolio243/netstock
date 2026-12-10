import type { VisionProviderName } from '@netstock/shared';

export interface VisionImage {
  data: Buffer;
  mimeType: string;
}

/**
 * A multimodal model that reads a label photo. Implementations only talk HTTP and return the model's raw text;
 * parsing, validation and fallback live in VisionService so every provider is held to the same rules.
 */
export interface VisionProvider {
  readonly name: VisionProviderName;
  readonly model: string;
  /** False when the API key is missing: the provider is skipped instead of failing at request time. */
  readonly configured: boolean;
  extract(image: VisionImage, prompt: string, signal: AbortSignal): Promise<string>;
}

export type VisionErrorCode =
  'RATE_LIMITED' | 'TIMEOUT' | 'HTTP_ERROR' | 'BAD_RESPONSE' | 'NOT_CONFIGURED' | 'NETWORK';

/** Any provider failure. Messages never include API keys or the image. */
export class VisionProviderError extends Error {
  constructor(
    readonly code: VisionErrorCode,
    message: string,
    readonly httpStatus?: number,
  ) {
    super(message);
    this.name = 'VisionProviderError';
  }
}

/** POSTs JSON and maps every failure mode to a VisionProviderError. */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  signal: AbortSignal,
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new VisionProviderError('TIMEOUT', 'El proveedor tardó demasiado');
    }
    throw new VisionProviderError('NETWORK', 'No se pudo conectar con el proveedor');
  }

  if (res.status === 429) {
    throw new VisionProviderError('RATE_LIMITED', 'Límite de uso del proveedor alcanzado', 429);
  }
  if (!res.ok) {
    // Provider error bodies can be long; keep a short excerpt for the server log only.
    const detail = (await res.text().catch(() => '')).slice(0, 200).replace(/\s+/g, ' ');
    throw new VisionProviderError('HTTP_ERROR', `HTTP ${res.status} ${detail}`.trim(), res.status);
  }
  try {
    return await res.json();
  } catch {
    throw new VisionProviderError('BAD_RESPONSE', 'Respuesta del proveedor no es JSON', res.status);
  }
}
