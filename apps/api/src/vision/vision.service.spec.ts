import { ServiceUnavailableException } from '@nestjs/common';
import type { VisionProviderName } from '@netstock/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VisionProviderError, type VisionProvider } from './providers/vision-provider.js';
import type { VisionLogService } from './vision-log.service.js';
import { VisionService, type VisionChain } from './vision.service.js';

const image = { data: Buffer.from('fake'), mimeType: 'image/jpeg' };
const goodAnswer = JSON.stringify({
  brand: 'MikroTik',
  model: 'RBLHG-5nD',
  serial: 'HD208A1B2C3',
  mac: '488f5a010203',
  gponSn: null,
  uncertain: [],
});

function provider(name: VisionProviderName, impl: () => Promise<string>, configured = true): VisionProvider {
  return { name, model: `${name}-model`, configured, extract: vi.fn(impl) };
}

describe('VisionService', () => {
  let log: { record: ReturnType<typeof vi.fn> };
  const make = (chain: Omit<VisionChain, 'timeoutMs'>) =>
    new VisionService({ ...chain, timeoutMs: 5_000 }, log as unknown as VisionLogService);

  beforeEach(() => {
    log = { record: vi.fn().mockResolvedValue(undefined) };
  });

  it('uses the primary provider and does not touch the fallback when it succeeds', async () => {
    const primary = provider('gemini', async () => goodAnswer);
    const fallback = provider('groq', async () => goodAnswer);

    const result = await make({ primary, fallback }).extract(image, 'user-1');

    expect(result).toMatchObject({ provider: 'gemini', model: 'gemini-model', fallbackUsed: false });
    expect(result.fields.serial).toEqual({ value: 'HD208A1B2C3', confidence: 'high' });
    expect(result.fields.mac).toEqual({ value: '48:8F:5A:01:02:03', confidence: 'high' });
    expect(fallback.extract).not.toHaveBeenCalled();
    expect(log.record).toHaveBeenCalledOnce();
    expect(log.record).toHaveBeenCalledWith(
      expect.objectContaining({ provider: 'gemini', success: true, isFallback: false, userId: 'user-1' }),
    );
  });

  it('falls back when the primary answers 429', async () => {
    const primary = provider('gemini', async () => {
      throw new VisionProviderError('RATE_LIMITED', 'quota', 429);
    });
    const fallback = provider('groq', async () => goodAnswer);

    const result = await make({ primary, fallback }).extract(image, 'user-1');

    expect(result).toMatchObject({ provider: 'groq', fallbackUsed: true });
    expect(log.record).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        provider: 'gemini',
        success: false,
        errorCode: 'RATE_LIMITED',
        httpStatus: 429,
      }),
    );
    expect(log.record).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ provider: 'groq', success: true, isFallback: true }),
    );
  });

  it.each([
    ['a server error', new VisionProviderError('HTTP_ERROR', 'HTTP 503', 503), 'HTTP_ERROR'],
    ['a timeout', Object.assign(new Error('timed out'), { name: 'TimeoutError' }), 'TIMEOUT'],
    ['a network error', new TypeError('fetch failed'), 'NETWORK'],
  ])('falls back on %s', async (_label, error, code) => {
    const primary = provider('gemini', async () => {
      throw error;
    });
    const fallback = provider('openrouter', async () => goodAnswer);

    const result = await make({ primary, fallback }).extract(image, null);

    expect(result.provider).toBe('openrouter');
    expect(log.record).toHaveBeenNthCalledWith(1, expect.objectContaining({ errorCode: code }));
  });

  it('falls back when the primary answers something that is not the expected JSON', async () => {
    const primary = provider('gemini', async () => 'Sorry, I cannot read that label.');
    const fallback = provider('groq', async () => '```json\n' + goodAnswer + '\n```');

    const result = await make({ primary, fallback }).extract(image, null);

    expect(result.provider).toBe('groq');
    expect(log.record).toHaveBeenNthCalledWith(1, expect.objectContaining({ errorCode: 'BAD_RESPONSE' }));
  });

  it('does not fall back on a valid answer with low-confidence fields (the technician reviews them)', async () => {
    const primary = provider('gemini', async () => JSON.stringify({ serial: '', mac: 'XX', uncertain: [] }));
    const fallback = provider('groq', async () => goodAnswer);

    const result = await make({ primary, fallback }).extract(image, null);

    expect(result.provider).toBe('gemini');
    expect(result.fields.serial.confidence).toBe('low');
    expect(result.fields.mac).toEqual({ value: 'XX', confidence: 'low' });
    expect(fallback.extract).not.toHaveBeenCalled();
    expect(log.record).toHaveBeenCalledWith(
      expect.objectContaining({ lowFields: ['brand', 'model', 'serial', 'mac'] }),
    );
  });

  it('skips a primary without API key and goes straight to the fallback', async () => {
    const primary = provider('gemini', async () => goodAnswer, false);
    const fallback = provider('groq', async () => goodAnswer);

    const result = await make({ primary, fallback }).extract(image, null);

    expect(result).toMatchObject({ provider: 'groq', fallbackUsed: true });
    expect(primary.extract).not.toHaveBeenCalled();
  });

  it('returns 503 VISION_UNAVAILABLE when both providers fail', async () => {
    const fail = async (): Promise<string> => {
      throw new VisionProviderError('HTTP_ERROR', 'HTTP 500', 500);
    };
    const service = make({ primary: provider('gemini', fail), fallback: provider('groq', fail) });

    const error = await service.extract(image, null).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect((error as ServiceUnavailableException).getResponse()).toMatchObject({
      code: 'VISION_UNAVAILABLE',
    });
    expect(log.record).toHaveBeenCalledTimes(2);
  });

  it('says the free quota ran out when every provider was rate limited', async () => {
    const limited = async (): Promise<string> => {
      throw new VisionProviderError('RATE_LIMITED', 'quota', 429);
    };
    const service = make({ primary: provider('gemini', limited), fallback: provider('groq', limited) });

    const error = (await service
      .extract(image, null)
      .catch((e: unknown) => e)) as ServiceUnavailableException;

    expect((error.getResponse() as { message: string }).message).toMatch(/límite gratuito/);
  });

  it('returns 503 VISION_DISABLED when no provider has an API key', async () => {
    const service = make({
      primary: provider('gemini', async () => goodAnswer, false),
      fallback: provider('groq', async () => goodAnswer, false),
    });

    const error = (await service
      .extract(image, null)
      .catch((e: unknown) => e)) as ServiceUnavailableException;

    expect(error.getResponse()).toMatchObject({ code: 'VISION_DISABLED' });
    expect(service.availableProviders).toEqual([]);
  });

  it('tries the provider only once when the fallback is the same provider or "none"', async () => {
    const fail = async (): Promise<string> => {
      throw new VisionProviderError('HTTP_ERROR', 'HTTP 500', 500);
    };
    const primary = provider('gemini', fail);

    await expect(make({ primary, fallback: null }).extract(image, null)).rejects.toThrow(
      ServiceUnavailableException,
    );
    await expect(
      make({ primary, fallback: provider('gemini', fail) }).extract(image, null),
    ).rejects.toThrow();
    expect(primary.extract).toHaveBeenCalledTimes(2);
  });
});
