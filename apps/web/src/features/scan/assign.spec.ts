import { describe, expect, it } from 'vitest';
import type { VisionExtractResponse } from '@netstock/shared';
import { assignRole, suggestRole, toAiPrefill, toPrefill, type ScannedCode } from './assign';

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

describe('AI read prefill', () => {
  const response = (overrides: Partial<VisionExtractResponse> = {}): VisionExtractResponse => ({
    fields: {
      brand: { value: 'MikroTik', confidence: 'high' },
      model: { value: 'RBLHG-5nD', confidence: 'high' },
      serial: { value: 'HD208A1B2C3', confidence: 'high' },
      mac: { value: '48:8F:5A:01:02:03', confidence: 'high' },
      gponSn: { value: null, confidence: 'high' },
    },
    brandId: 'b-mk',
    modelId: 'm-lhg',
    provider: 'gemini',
    model: 'gemini-test',
    latencyMs: 900,
    fallbackUsed: false,
    ...overrides,
  });

  it('maps a confident read without review flags', () => {
    expect(toAiPrefill(response())).toEqual({
      serial: 'HD208A1B2C3',
      source: 'AI_VISION',
      mac: '48:8F:5A:01:02:03',
      gponSn: undefined,
      brandId: 'b-mk',
      modelId: 'm-lhg',
      lowConfidence: [],
      aiRead: { brand: 'MikroTik', model: 'RBLHG-5nD', provider: 'gemini' },
    });
  });

  it('flags low-confidence fields and anything not found in the catalog', () => {
    const base = response();
    const prefill = toAiPrefill(
      response({
        fields: {
          ...base.fields,
          serial: { value: null, confidence: 'low' },
          mac: { value: '48:8F:5A:01:O2', confidence: 'low' },
        },
        modelId: null,
      }),
    );
    expect(prefill.serial).toBe('');
    expect(prefill.lowConfidence).toEqual(['modelId', 'serial', 'mac']);
  });
});
