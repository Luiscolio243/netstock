import { z } from 'zod';
import { classifyCode, isGponSn, normalizeMac, normalizeSerial } from './identifiers.js';

/**
 * AI vision fallback: types and pure helpers shared by the API (parsing the model's answer)
 * and the web app (rendering low-confidence fields).
 */

export const VISION_PROVIDERS = ['gemini', 'groq', 'openrouter'] as const;
export type VisionProviderName = (typeof VISION_PROVIDERS)[number];

export type Confidence = 'high' | 'low';

export interface VisionField {
  value: string | null;
  confidence: Confidence;
}

export const VISION_FIELDS = ['brand', 'model', 'serial', 'mac', 'gponSn'] as const;
export type VisionFieldName = (typeof VISION_FIELDS)[number];

export type VisionFields = Record<VisionFieldName, VisionField>;

/** Response of POST /api/vision/extract. */
export interface VisionExtractResponse {
  fields: VisionFields;
  /** Catalog match for the brand/model text, when one was found. */
  brandId: string | null;
  modelId: string | null;
  provider: VisionProviderName;
  model: string;
  latencyMs: number;
  /** True when the primary provider failed and the fallback answered. */
  fallbackUsed: boolean;
}

/** Response of GET /api/vision/status: lets the web app hide the button when no provider is configured. */
export interface VisionStatusResponse {
  enabled: boolean;
  providers: VisionProviderName[];
}

/** Instruction sent with every image. The model must answer with this exact JSON shape and nothing else. */
export const VISION_PROMPT = `You read equipment labels of network devices (ONUs such as Cdata or Tenda, and MikroTik routers/antennas).
Extract from the label in the image:
- brand: manufacturer name (e.g. "Cdata", "Tenda", "MikroTik")
- model: model name or code as printed (e.g. "FD511G-X", "RBLHG-5nD", "LHG 5")
- serial: the S/N (serial number) printed on the label
- mac: the MAC address (12 hex digits), if printed
- gponSn: the GPON SN (4 letters + 8 hex digits, e.g. "DACM1A2B3C4D"), if printed
Rules:
- Copy values exactly as printed. Do not invent or guess characters.
- Use null for anything that is not visible.
- List in "uncertain" every field you could not read clearly (blurry, cut off, ambiguous characters like 0/O or 1/I).
Respond with ONLY this JSON object, no markdown and no extra text:
{"brand": string|null, "model": string|null, "serial": string|null, "mac": string|null, "gponSn": string|null, "uncertain": string[]}`;

const rawValue = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => {
    if (v === undefined || v === null) return null;
    const text = String(v).trim();
    return text === '' || /^(null|n\/a|none|unknown)$/i.test(text) ? null : text;
  });

/** What the model answers. Lenient on purpose: anything odd is flagged as low confidence, not rejected. */
export const rawVisionSchema = z.object({
  brand: rawValue,
  model: rawValue,
  serial: rawValue,
  mac: rawValue,
  gponSn: rawValue,
  uncertain: z
    .array(z.string())
    .nullish()
    .transform((v) => v ?? []),
});
export type RawVision = z.output<typeof rawVisionSchema>;

/** Thrown when the model's text cannot be turned into the expected JSON object. */
export class VisionParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VisionParseError';
  }
}

/** Pulls the JSON object out of the model's text, tolerating ```json fences and prose around it. */
export function extractJsonObject(text: string): unknown {
  const unfenced = text.replace(/```(?:json)?/gi, '').trim();
  const start = unfenced.indexOf('{');
  const end = unfenced.lastIndexOf('}');
  if (start === -1 || end <= start) throw new VisionParseError('La respuesta no contiene un objeto JSON');
  try {
    return JSON.parse(unfenced.slice(start, end + 1));
  } catch {
    throw new VisionParseError('La respuesta no es JSON válido');
  }
}

const SERIAL_CHARS = /^[A-Z0-9\-/._]+$/;

/**
 * Turns the model's raw text into normalized fields with a confidence flag.
 * Never invents a value: a field that fails validation keeps what the model read and is marked "low",
 * so the technician sees it highlighted and fixes it before saving.
 */
export function parseVisionResponse(text: string): VisionFields {
  const parsed = rawVisionSchema.safeParse(extractJsonObject(text));
  if (!parsed.success) throw new VisionParseError('La respuesta no tiene el formato esperado');
  const raw = parsed.data;
  const uncertain = new Set(raw.uncertain.map((f) => f.trim().toLowerCase()));
  const flagged = (name: VisionFieldName) => uncertain.has(name.toLowerCase());

  const field = (value: string | null, valid: boolean, name: VisionFieldName): VisionField => ({
    value,
    confidence: valid && !flagged(name) ? 'high' : 'low',
  });

  const serial = raw.serial ? normalizeSerial(raw.serial) : null;
  const serialValid =
    serial !== null &&
    serial.length >= 3 &&
    serial.length <= 64 &&
    SERIAL_CHARS.test(serial) &&
    // A MAC in the serial slot usually means the model mixed up the fields.
    classifyCode(serial) !== 'mac';

  const macNormalized = raw.mac ? normalizeMac(raw.mac) : null;
  const gponSn = raw.gponSn ? normalizeSerial(raw.gponSn) : null;

  return {
    brand: field(raw.brand, raw.brand !== null, 'brand'),
    model: field(raw.model, raw.model !== null, 'model'),
    serial: field(serial, serialValid, 'serial'),
    // Optional fields: absent is fine; present but malformed is low (the raw text is kept for review).
    mac: raw.mac
      ? field(macNormalized ?? raw.mac.toUpperCase(), macNormalized !== null, 'mac')
      : field(null, true, 'mac'),
    gponSn: gponSn ? field(gponSn, isGponSn(gponSn), 'gponSn') : field(null, true, 'gponSn'),
  };
}

// ---------- Catalog matching ----------

export interface CatalogBrand {
  id: string;
  name: string;
  models: Array<{ id: string; name: string; aliases: string[] }>;
}

const comparable = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

function textMatches(read: string, candidate: string): boolean {
  const a = comparable(read);
  const b = comparable(candidate);
  if (!a || !b) return false;
  if (a === b) return true;
  // "RBLHG-5nD r2" vs "RBLHG-5nD": containment, but only for names long enough to be meaningful.
  return Math.min(a.length, b.length) >= 3 && (a.includes(b) || b.includes(a));
}

export interface CatalogMatch {
  brandId: string | null;
  modelId: string | null;
  /** The brand was matched by name (not only inferred from the model). */
  brandMatched: boolean;
  /** The model was matched by name or alias (not just the brand's only model). */
  modelMatched: boolean;
}

/**
 * Maps the brand/model text read by the AI to catalog ids.
 * The catalog is data (brands are added from the admin panel), so this works for future brands without code.
 */
export function matchCatalog(
  brands: CatalogBrand[],
  brandText: string | null,
  modelText: string | null,
): CatalogMatch {
  let brand = brandText ? brands.find((b) => textMatches(brandText, b.name)) : undefined;
  const brandMatched = Boolean(brand);

  const modelIn = (b: CatalogBrand) =>
    modelText
      ? b.models.find((m) => [m.name, ...m.aliases].some((n) => textMatches(modelText, n)))
      : undefined;

  let model = brand ? modelIn(brand) : undefined;
  if (!brand && modelText) {
    // Brand not printed or misread: infer it from a model that matches in exactly one brand.
    const hits = brands.flatMap((b) => {
      const m = modelIn(b);
      return m ? [{ b, m }] : [];
    });
    if (hits.length === 1) {
      brand = hits[0].b;
      model = hits[0].m;
    }
  }
  const modelMatched = Boolean(model);
  // Generic ONUs: a brand with a single model needs no model text.
  if (brand && !model && brand.models.length === 1) model = brand.models[0];

  return { brandId: brand?.id ?? null, modelId: model?.id ?? null, brandMatched, modelMatched };
}
