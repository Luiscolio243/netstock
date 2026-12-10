import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeminiProvider } from './gemini.provider.js';
import { createGroqProvider, createOpenRouterProvider } from './openai-compatible.provider.js';
import { VisionProviderError } from './vision-provider.js';

const image = { data: Buffer.from('img'), mimeType: 'image/jpeg' };
const signal = new AbortController().signal;

function mockFetch(status: number, body: unknown) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => vi.unstubAllGlobals());

describe('GeminiProvider', () => {
  const gemini = new GeminiProvider('test-key', 'gemini-test');

  it('sends the image inline with the key in a header and returns the text', async () => {
    const fetchMock = mockFetch(200, { candidates: [{ content: { parts: [{ text: '{"serial":"X1"}' }] } }] });

    await expect(gemini.extract(image, 'prompt', signal)).resolves.toBe('{"serial":"X1"}');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
    expect(url).not.toContain('test-key');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('test-key');
    const body = JSON.parse(init.body as string);
    expect(body.contents[0].parts[1].inline_data).toEqual({
      mime_type: 'image/jpeg',
      data: Buffer.from('img').toString('base64'),
    });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
  });

  it('maps 429 to RATE_LIMITED', async () => {
    mockFetch(429, { error: { message: 'Resource exhausted' } });
    await expect(gemini.extract(image, 'p', signal)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      httpStatus: 429,
    });
  });

  it('maps an empty answer (e.g. blocked by safety) to BAD_RESPONSE', async () => {
    mockFetch(200, { candidates: [{ finishReason: 'SAFETY' }] });
    await expect(gemini.extract(image, 'p', signal)).rejects.toMatchObject({ code: 'BAD_RESPONSE' });
  });

  it('refuses to call the API without a key', async () => {
    const fetchMock = mockFetch(200, {});
    const unconfigured = new GeminiProvider(undefined, 'gemini-test');
    expect(unconfigured.configured).toBe(false);
    await expect(unconfigured.extract(image, 'p', signal)).rejects.toBeInstanceOf(VisionProviderError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('OpenAI-compatible providers', () => {
  it('Groq sends a data URL image with JSON mode and returns the message content', async () => {
    const fetchMock = mockFetch(200, { choices: [{ message: { content: '{"serial":"X1"}' } }] });

    await expect(createGroqProvider('k', 'qwen/test').extract(image, 'prompt', signal)).resolves.toBe(
      '{"serial":"X1"}',
    );

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer k');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('qwen/test');
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.messages[0].content[1].image_url.url).toMatch(/^data:image\/jpeg;base64,/);
  });

  it('OpenRouter does not force JSON mode (its router may pick models without it)', async () => {
    const fetchMock = mockFetch(200, { choices: [{ message: { content: [{ type: 'text', text: '{}' }] } }] });

    await expect(createOpenRouterProvider('k', 'openrouter/free').extract(image, 'p', signal)).resolves.toBe(
      '{}',
    );
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.response_format).toBeUndefined();
  });

  it('maps HTTP errors and timeouts', async () => {
    mockFetch(500, 'upstream exploded');
    await expect(createGroqProvider('k', 'm').extract(image, 'p', signal)).rejects.toMatchObject({
      code: 'HTTP_ERROR',
      httpStatus: 500,
    });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(Object.assign(new Error('t'), { name: 'TimeoutError' })),
    );
    await expect(createGroqProvider('k', 'm').extract(image, 'p', signal)).rejects.toMatchObject({
      code: 'TIMEOUT',
    });
  });
});
