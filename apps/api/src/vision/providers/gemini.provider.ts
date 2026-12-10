import { postJson, VisionProviderError, type VisionImage, type VisionProvider } from './vision-provider.js';

interface GeminiResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>;
}

/** Google Gemini (AI Studio) generateContent API with inline image data and JSON output. */
export class GeminiProvider implements VisionProvider {
  readonly name = 'gemini' as const;

  constructor(
    private readonly apiKey: string | undefined,
    readonly model: string,
    private readonly baseUrl = 'https://generativelanguage.googleapis.com/v1beta',
  ) {}

  get configured(): boolean {
    return Boolean(this.apiKey);
  }

  async extract(image: VisionImage, prompt: string, signal: AbortSignal): Promise<string> {
    if (!this.apiKey) throw new VisionProviderError('NOT_CONFIGURED', 'Falta GEMINI_API_KEY');
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:generateContent`;
    const body = {
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt },
            { inline_data: { mime_type: image.mimeType, data: image.data.toString('base64') } },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 },
    };
    // Key in a header, not in the query string, so it never shows up in URL logs.
    const json = (await postJson(url, { 'x-goog-api-key': this.apiKey }, body, signal)) as GeminiResponse;
    const text = json.candidates?.[0]?.content?.parts
      ?.map((p) => p.text ?? '')
      .join('')
      .trim();
    if (!text) {
      const reason = json.candidates?.[0]?.finishReason ?? 'sin candidatos';
      throw new VisionProviderError('BAD_RESPONSE', `Gemini no devolvió texto (${reason})`);
    }
    return text;
  }
}
