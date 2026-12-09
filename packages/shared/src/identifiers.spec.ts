import { describe, expect, it } from 'vitest';
import {
  classifyCode,
  isValidMac,
  matchesSerialPattern,
  normalizeMac,
  normalizeSerial,
} from './identifiers.js';

describe('identifiers', () => {
  it('normalizes serials to uppercase without spaces', () => {
    expect(normalizeSerial('  hce08 1234abc ')).toBe('HCE081234ABC');
  });

  it.each([
    ['aa:bb:cc:dd:ee:ff', 'AA:BB:CC:DD:EE:FF'],
    ['AA-BB-CC-DD-EE-FF', 'AA:BB:CC:DD:EE:FF'],
    ['aabb.ccdd.eeff', 'AA:BB:CC:DD:EE:FF'],
    ['AABBCCDDEEFF', 'AA:BB:CC:DD:EE:FF'],
  ])('normalizes MAC %s', (raw, expected) => {
    expect(normalizeMac(raw)).toBe(expected);
  });

  it('rejects things that are not MACs', () => {
    expect(isValidMac('AABBCCDDEE')).toBe(false);
    expect(isValidMac('ZTEG12345678')).toBe(false);
    expect(normalizeMac('HCE08ABCDEF1')).toBeNull();
  });

  it('classifies scanned codes', () => {
    expect(classifyCode('48:8F:5A:01:02:03')).toBe('mac');
    expect(classifyCode('DACM1A2B3C4D')).toBe('gponSn');
    expect(classifyCode('CDTCAF123456789')).toBe('serial');
  });

  it('checks optional serial patterns without throwing on bad regexes', () => {
    expect(matchesSerialPattern('hce081234', '^HCE')).toBe(true);
    expect(matchesSerialPattern('XYZ', '^HCE')).toBe(false);
    expect(matchesSerialPattern('XYZ', null)).toBe(true);
    expect(matchesSerialPattern('XYZ', '([')).toBe(true);
  });
});
