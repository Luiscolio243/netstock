import { describe, expect, it } from 'vitest';
import {
  extractJsonObject,
  matchCatalog,
  parseVisionResponse,
  VisionParseError,
  type CatalogBrand,
} from './vision.js';

const answer = (fields: Record<string, unknown>) => JSON.stringify({ uncertain: [], ...fields });

describe('extractJsonObject', () => {
  it('accepts plain JSON', () => {
    expect(extractJsonObject('{"serial":"ABC123"}')).toEqual({ serial: 'ABC123' });
  });

  it('strips markdown fences and prose around the object', () => {
    const text = 'Here is the label:\n```json\n{"serial": "ABC123"}\n```\nHope it helps!';
    expect(extractJsonObject(text)).toEqual({ serial: 'ABC123' });
  });

  it('throws VisionParseError when there is no JSON', () => {
    expect(() => extractJsonObject('I cannot read this label')).toThrow(VisionParseError);
    expect(() => extractJsonObject('{"serial": ')).toThrow(VisionParseError);
  });
});

describe('parseVisionResponse', () => {
  it('normalizes a clean answer and marks everything high', () => {
    const fields = parseVisionResponse(
      answer({
        brand: 'MikroTik',
        model: 'RBLHG-5nD',
        serial: ' hd208a1b2c3 ',
        mac: '48-8f-5a-01-02-03',
        gponSn: null,
      }),
    );
    expect(fields).toEqual({
      brand: { value: 'MikroTik', confidence: 'high' },
      model: { value: 'RBLHG-5nD', confidence: 'high' },
      serial: { value: 'HD208A1B2C3', confidence: 'high' },
      mac: { value: '48:8F:5A:01:02:03', confidence: 'high' },
      gponSn: { value: null, confidence: 'high' },
    });
  });

  it.each(['48:8F:5A:01:02:03', '488f.5a01.0203', '488F5A010203'])('normalizes MAC %s', (mac) => {
    const fields = parseVisionResponse(answer({ serial: 'HD208A1B2C3', mac }));
    expect(fields.mac).toEqual({ value: '48:8F:5A:01:02:03', confidence: 'high' });
  });

  it('keeps a malformed MAC for review with low confidence', () => {
    const fields = parseVisionResponse(answer({ serial: 'HD208A1B2C3', mac: '48:8F:5A:01:O2' }));
    expect(fields.mac).toEqual({ value: '48:8F:5A:01:O2', confidence: 'low' });
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['empty', '   '],
    ['"null" as text', 'null'],
  ])('marks a %s serial as low', (_label, serial) => {
    const fields = parseVisionResponse(answer({ serial }));
    expect(fields.serial).toEqual({ value: null, confidence: 'low' });
  });

  it('flags a serial that is too short, has odd characters or is really a MAC', () => {
    expect(parseVisionResponse(answer({ serial: 'AB' })).serial.confidence).toBe('low');
    expect(parseVisionResponse(answer({ serial: 'HD20#8A1' })).serial.confidence).toBe('low');
    expect(parseVisionResponse(answer({ serial: '48:8F:5A:01:02:03' })).serial.confidence).toBe('low');
  });

  it('marks fields the model reported as uncertain', () => {
    const fields = parseVisionResponse(
      JSON.stringify({ serial: 'HD208A1B2C3', model: 'LHG 5', uncertain: ['serial', 'Model'] }),
    );
    expect(fields.serial).toEqual({ value: 'HD208A1B2C3', confidence: 'low' });
    expect(fields.model).toEqual({ value: 'LHG 5', confidence: 'low' });
  });

  it('validates the GPON SN format', () => {
    expect(parseVisionResponse(answer({ serial: 'X1234', gponSn: 'dacm1a2b3c4d' })).gponSn).toEqual({
      value: 'DACM1A2B3C4D',
      confidence: 'high',
    });
    expect(parseVisionResponse(answer({ serial: 'X1234', gponSn: 'DACM1A2B' })).gponSn.confidence).toBe(
      'low',
    );
  });

  it('accepts numeric serials and treats a missing "uncertain" list as empty', () => {
    const fields = parseVisionResponse('{"serial": 123456789, "brand": null}');
    expect(fields.serial).toEqual({ value: '123456789', confidence: 'high' });
    expect(fields.brand).toEqual({ value: null, confidence: 'low' });
  });

  it('rejects answers with the wrong shape', () => {
    expect(() => parseVisionResponse('{"serial": {"value": "X"}}')).toThrow(VisionParseError);
    expect(() => parseVisionResponse('[1, 2, 3]')).toThrow(VisionParseError);
  });
});

describe('matchCatalog', () => {
  const catalog: CatalogBrand[] = [
    { id: 'b-cdata', name: 'Cdata', models: [{ id: 'm-cdata', name: 'ONU genérica', aliases: [] }] },
    {
      id: 'b-mk',
      name: 'MikroTik',
      models: [
        { id: 'm-lhg', name: 'LHG 5', aliases: ['RBLHG-5nD'] },
        { id: 'm-rb951', name: 'RB951Ui-2HnD', aliases: [] },
      ],
    },
  ];

  it('matches brand and model by name or alias, ignoring case and punctuation', () => {
    expect(matchCatalog(catalog, 'MIKROTIK', 'RBLHG-5nD')).toMatchObject({
      brandId: 'b-mk',
      modelId: 'm-lhg',
    });
    expect(matchCatalog(catalog, 'Mikrotik', 'rb951ui 2hnd')).toMatchObject({
      brandId: 'b-mk',
      modelId: 'm-rb951',
      modelMatched: true,
    });
  });

  it('infers the brand from a model that only one brand has', () => {
    expect(matchCatalog(catalog, null, 'LHG5')).toMatchObject({
      brandId: 'b-mk',
      modelId: 'm-lhg',
      brandMatched: false,
    });
  });

  it("picks a brand's only model without claiming it matched", () => {
    expect(matchCatalog(catalog, 'C-DATA', 'FD511G-X')).toEqual({
      brandId: 'b-cdata',
      modelId: 'm-cdata',
      brandMatched: true,
      modelMatched: false,
    });
  });

  it('returns nulls for unknown brands', () => {
    expect(matchCatalog(catalog, 'Huawei', 'HG8245H')).toMatchObject({ brandId: null, modelId: null });
  });
});
