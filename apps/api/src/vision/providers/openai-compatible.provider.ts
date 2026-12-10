import type { VisionProviderName } from '@netstock/shared';
import { postJson, VisionProviderError, type VisionImage, type VisionProvider } from './vision-provider.js';

interface ChatCompletionResponse {
  choices?: Array<{ message?: { content?: string | Array<{ type: string; text?: string }> | null } }>;
}

interface Options {
  name: VisionProviderName;
  apiKey: string | undefined;
  model: string;
  baseUrl: string;
  /** Send response_format json_object. Off for routers whose models may not all support it. */
  jsonMode: boolean;
  extraHeaders?: Record<string, string>;
}

/** Any OpenAI-style /chat/completions API with image_url content parts (Groq, OpenRouter). */
export class OpenAiCompatibleProvider implements VisionProvider {
  readonly name: VisionProviderName;
  readonly model: string;

  constructor(private readonly options: Options) {
    this.name = options.name;
    this.model = options.model;
  }

  get configured(): boolean {
    return Boolean(this.options.apiKey);
  }

  async extract(image: VisionImage, prompt: string, signal: AbortSignal): Promise<string> {
    const { apiKey, baseUrl, jsonMode, extraHeaders } = this.options;
    if (!apiKey) throw new VisionProviderError('NOT_CONFIGURED', `Falta la API key de ${this.name}`);
    const body = {
      model: this.model,
      temperature: 0,
      ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: `data:${image.mimeType};base64,${image.data.toString('base64')}` },
            },
          ],
        },
      ],
    };
    const json = (await postJson(
      `${baseUrl}/chat/completions`,
      { Authorization: `Bearer ${apiKey}`, ...extraHeaders },
      body,
      signal,
    )) as ChatCompletionResponse;

    const content = json.choices?.[0]?.message?.content;
    const text = (
      Array.isArray(content) ? content.map((part) => part.text ?? '').join('') : (content ?? '')
    ).trim();
    if (!text) throw new VisionProviderError('BAD_RESPONSE', `${this.name} no devolvió texto`);
    return text;
  }
}

export const createGroqProvider = (apiKey: string | undefined, model: string) =>
  new OpenAiCompatibleProvider({
    name: 'groq',
    apiKey,
    model,
    baseUrl: 'https://api.groq.com/openai/v1',
    jsonMode: true,
  });

export const createOpenRouterProvider = (apiKey: string | undefined, model: string) =>
  new OpenAiCompatibleProvider({
    name: 'openrouter',
    apiKey,
    model,
    baseUrl: 'https://openrouter.ai/api/v1',
    jsonMode: false,
    extraHeaders: { 'X-Title': 'NetStock' },
  });
