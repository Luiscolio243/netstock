import { describe, expect, it } from 'vitest';
import { assignRole, suggestRole, toPrefill, type ScannedCode } from './assign';

describe('label code assignment', () => {
  it('suggests S/N, MAC and GPON SN once each, then "extra"', () => {
    const codes: ScannedCode[] = [];
    for (const value of ['CDTC12345678901', '48:8F:5A:01:02:03', 'DACM1A2B3C4D', 'OTHER-CODE']) {
      codes.push({ value, role: suggestRole(value, codes) });
    }
    expect(codes.map((c) => c.role)).toEqual(['serial', 'mac', 'gponSn', 'extra']);
  });

  it('moves the previous holder to "extra" when a unique role is reassigned', () => {
    const codes: ScannedCode[] = [
      { value: 'A111', role: 'serial' },
      { value: 'B222', role: 'extra' },
    ];
    expect(assignRole(codes, 1, 'serial').map((c) => c.role)).toEqual(['extra', 'serial']);
  });

  it('uses the GPON SN as serial when no S/N was picked', () => {
    expect(toPrefill([{ value: 'dacm1a2b3c4d', role: 'gponSn' }])).toEqual({
      serial: 'DACM1A2B3C4D',
      source: 'BARCODE',
      mac: undefined,
      gponSn: undefined,
      extraIds: undefined,
    });
  });

  it('builds a full prefill with normalized values and extras', () => {
    const prefill = toPrefill([
      { value: 'cdtc123', role: 'serial' },
      { value: '488f5a010203', role: 'mac' },
      { value: 'XYZ', role: 'extra' },
      { value: 'NOPE', role: 'ignore' },
    ]);
    expect(prefill).toEqual({
      serial: 'CDTC123',
      source: 'BARCODE',
      mac: '48:8F:5A:01:02:03',
      gponSn: undefined,
      extraIds: { Código: 'XYZ' },
    });
  });

  it('returns null without any serial candidate', () => {
    expect(toPrefill([{ value: '488f5a010203', role: 'mac' }])).toBeNull();
  });
});
