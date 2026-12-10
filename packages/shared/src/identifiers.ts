/**
 * Normalization and classification of the identifiers printed on device labels.
 *
 * ONU labels usually carry several barcodes (S/N, MAC, GPON SN). The scanner
 * reads them all and these helpers suggest which form field each one belongs to.
 */

const MAC_HEX_ONLY = /^[0-9A-F]{12}$/;
const GPON_SN = /^[A-Z]{4}[0-9A-F]{8}$/; // 4-letter vendor id + 8 hex, e.g. DACM1A2B3C4D

/** Trim, uppercase and drop inner whitespace. Serial numbers are case-insensitive. */
export function normalizeSerial(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, '');
}

/** Strip separators from a MAC and return only the 12 hex digits, or null if it is not a MAC. */
function macHex(raw: string): string | null {
  const hex = raw
    .trim()
    .toUpperCase()
    .replace(/[^0-9A-F]/g, '');
  const separatorsOnly = raw
    .trim()
    .toUpperCase()
    .replace(/[0-9A-F]/g, '');
  if (!MAC_HEX_ONLY.test(hex)) return null;
  if (separatorsOnly && !/^[:\-. ]*$/.test(separatorsOnly)) return null;
  return hex;
}

export function isValidMac(raw: string): boolean {
  return macHex(raw) !== null;
}

/** Returns the canonical AA:BB:CC:DD:EE:FF form, or null when the input is not a MAC address. */
export function normalizeMac(raw: string): string | null {
  const hex = macHex(raw);
  return hex ? hex.match(/.{2}/g)!.join(':') : null;
}

/**
 * Devices reported by the agent without a readable serial (they need Netinstall) get a provisional serial
 * built from their MAC. When the agent later reads the real serial it replaces this one, keeping the history.
 */
export const PLACEHOLDER_SERIAL_PREFIX = 'SIN-SN-';

export function placeholderSerial(mac: string): string {
  const hex = macHex(mac);
  if (!hex) throw new Error(`Invalid MAC: ${mac}`);
  return PLACEHOLDER_SERIAL_PREFIX + hex;
}

export function isPlaceholderSerial(serial: string): boolean {
  return serial.startsWith(PLACEHOLDER_SERIAL_PREFIX);
}

export function isGponSn(raw: string): boolean {
  return GPON_SN.test(normalizeSerial(raw));
}

export type CodeKind = 'mac' | 'gponSn' | 'serial';

/** Best guess of which field a scanned code belongs to. The user always confirms. */
export function classifyCode(raw: string): CodeKind {
  if (isValidMac(raw)) return 'mac';
  if (isGponSn(raw)) return 'gponSn';
  return 'serial';
}

/** Checks a serial against a brand's optional regex (stored in the catalog). Invalid regexes never block. */
export function matchesSerialPattern(serial: string, pattern: string | null | undefined): boolean {
  if (!pattern) return true;
  try {
    return new RegExp(pattern).test(normalizeSerial(serial));
  } catch {
    return true;
  }
}
