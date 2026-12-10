import {
  classifyCode,
  normalizeMac,
  normalizeSerial,
  type VisionExtractResponse,
  type VisionProviderName,
} from '@netstock/shared';

export type CodeRole = 'serial' | 'mac' | 'gponSn' | 'extra' | 'ignore';

export interface ScannedCode {
  value: string;
  role: CodeRole;
}

export const ROLE_OPTIONS: Array<{ value: CodeRole; label: string }> = [
  { value: 'serial', label: 'S/N (serial)' },
  { value: 'mac', label: 'MAC' },
  { value: 'gponSn', label: 'GPON SN' },
  { value: 'extra', label: 'Otro identificador' },
  { value: 'ignore', label: 'Ignorar' },
];

/**
 * Suggests a role for a newly scanned code given the ones already assigned.
 * Only one code can be the S/N, the MAC or the GPON SN; the rest go to "extra".
 */
export function suggestRole(value: string, existing: ScannedCode[]): CodeRole {
  const taken = new Set(existing.map((c) => c.role));
  const kind = classifyCode(value);
  if (kind === 'mac') return taken.has('mac') ? 'extra' : 'mac';
  if (kind === 'gponSn') return taken.has('gponSn') ? 'extra' : 'gponSn';
  return taken.has('serial') ? 'extra' : 'serial';
}

/** Assigning a unique role to one code moves the previous holder to "extra". */
export function assignRole(codes: ScannedCode[], index: number, role: CodeRole): ScannedCode[] {
  return codes.map((code, i) => {
    if (i === index) return { ...code, role };
    if (role !== 'extra' && role !== 'ignore' && code.role === role) return { ...code, role: 'extra' };
    return code;
  });
}

/** Form fields that can be highlighted for review after an AI read. */
export type ReviewField = 'brand' | 'modelId' | 'serial' | 'mac' | 'gponSn';

export interface DevicePrefill {
  serial: string;
  /** How the serial was obtained: barcode, typed by hand or read from a photo by AI. */
  source: 'BARCODE' | 'MANUAL' | 'AI_VISION';
  mac?: string;
  gponSn?: string;
  extraIds?: Record<string, string>;
  brandId?: string;
  modelId?: string;
  /** AI read: fields the technician must double-check (shown in amber). */
  lowConfidence?: ReviewField[];
  /** AI read: brand/model text as printed, shown when it is not in the catalog. */
  aiRead?: { brand: string | null; model: string | null; provider: VisionProviderName };
  /** AI read: id of the label photo kept in memory (see labelPhoto.ts). */
  labelPhotoId?: string;
}

/** Builds the form prefill. If no S/N was picked but a GPON SN exists, the GPON SN is used as the serial. */
export function toPrefill(codes: ScannedCode[]): DevicePrefill | null {
  const find = (role: CodeRole) => codes.find((c) => c.role === role)?.value;
  const gponSn = find('gponSn');
  const serial = find('serial') ?? gponSn;
  if (!serial) return null;

  const extras = codes.filter((c) => c.role === 'extra').map((c) => c.value);
  const mac = find('mac');
  return {
    serial: normalizeSerial(serial),
    source: 'BARCODE',
    mac: mac ? (normalizeMac(mac) ?? mac) : undefined,
    gponSn: gponSn && gponSn !== serial ? normalizeSerial(gponSn) : undefined,
    extraIds: extras.length
      ? Object.fromEntries(
          extras.map((value, i) => [extras.length === 1 ? 'Código' : `Código ${i + 1}`, value]),
        )
      : undefined,
  };
}

/** Builds the form prefill from an AI read. Anything uncertain or not found in the catalog is flagged. */
export function toAiPrefill(res: VisionExtractResponse): DevicePrefill {
  const { fields } = res;
  const low: ReviewField[] = [];
  if (fields.brand.confidence === 'low' || !res.brandId) low.push('brand');
  if (fields.model.confidence === 'low' || !res.modelId) low.push('modelId');
  if (fields.serial.confidence === 'low') low.push('serial');
  if (fields.mac.confidence === 'low') low.push('mac');
  if (fields.gponSn.confidence === 'low') low.push('gponSn');

  return {
    serial: fields.serial.value ?? '',
    source: 'AI_VISION',
    mac: fields.mac.value ?? undefined,
    gponSn: fields.gponSn.value ?? undefined,
    brandId: res.brandId ?? undefined,
    modelId: res.modelId ?? undefined,
    lowConfidence: low,
    aiRead: { brand: fields.brand.value, model: fields.model.value, provider: res.provider },
  };
}
