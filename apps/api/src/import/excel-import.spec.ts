import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import {
  extractRows,
  findHeader,
  looksLikeXlsx,
  parseDate,
  parseStatus,
  readWorkbook,
  resolveRows,
  summarize,
  type ImportContext,
} from './excel-import.js';

const TZ = 'America/Mazatlan';
const NOW = new Date('2026-12-10T18:00:00Z');

/** Same layout as the workshop's file: two title lines, then the column titles in row 3, data from column B. */
async function workshopFile(sheets: Record<string, ExcelJS.CellValue[][]>): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  for (const [name, rows] of Object.entries(sheets)) {
    const ws = wb.addWorksheet(name);
    ws.getCell('B1').value = 'Recuperacion de equipos de red';
    ws.getCell('B2').value = ` ${name}`;
    ws.getRow(3).values = [
      null,
      'Fecha revisión',
      'Sucursal Origen',
      'Numero Serie',
      'Estatus Inicial',
      'Estatus Final',
      'Observaciones',
    ];
    rows.forEach((r, i) => (ws.getRow(4 + i).values = [null, ...r]));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const ctx: ImportContext = {
  brands: [
    {
      id: 'mk',
      name: 'MikroTik',
      models: [
        { id: 'lhg', name: 'LHG 5', aliases: ['RBLHG-5nD'] },
        { id: 'rb951', name: 'RB951Ui-2HnD', aliases: ['RB951'] },
      ],
    },
    { id: 'cd', name: 'Cdata', models: [{ id: 'onu', name: 'ONU genérica', aliases: [] }] },
  ],
  branches: [
    { id: 'lmm', name: 'Los Mochis', code: 'LMM' },
    { id: 'cln', name: 'Culiacán', code: 'CLN' },
  ],
  defaultBranchId: 'lmm',
  existingSerials: new Set(['HE0000000001']),
};

describe('parseStatus', () => {
  it.each([
    ['Recuperado', 'RECOVERED'],
    ['Reciclaje electronico', 'E_WASTE'],
    ['Reciclaje electrónico', 'E_WASTE'],
    ['Requiere Netinstall', 'NEEDS_NETINSTALL'],
    ['No enciende', 'NO_POWER'],
    ['Dañado', 'DAMAGED'],
    ['No funciona', 'DAMAGED'],
    ['Trabajando', null],
    ['RECOVERED', 'RECOVERED'],
    ['ok', 'RECOVERED'],
    ['', null],
  ])('%s → %s', (text, status) => {
    expect(parseStatus(text)).toBe(status);
  });
});

describe('parseDate', () => {
  it('reads a date-only Excel cell as that day at noon in the workshop', () => {
    const d = parseDate(new Date(Date.UTC(2026, 9, 27)), TZ) as Date;
    expect(d.toISOString()).toBe('2026-10-27T19:00:00.000Z');
  });

  it('keeps the time when the cell has one, and reads d/m/yyyy text', () => {
    expect((parseDate(new Date(Date.UTC(2026, 9, 27, 18, 30)), TZ) as Date).toISOString()).toBe(
      '2026-10-28T01:30:00.000Z',
    );
    expect((parseDate('27/10/2026', TZ) as Date).toISOString()).toBe('2026-10-27T19:00:00.000Z');
    expect((parseDate(46322, TZ) as Date).toISOString().slice(0, 10)).toBe('2026-10-27');
  });

  it('rejects impossible dates and leaves empty cells empty', () => {
    expect(parseDate('31/02/2026', TZ)).toBe('invalid');
    expect(parseDate('mañana', TZ)).toBe('invalid');
    expect(parseDate(null, TZ)).toBeNull();
  });
});

describe('findHeader', () => {
  it('needs a serial (or MAC) column plus another recognized one', () => {
    expect(findHeader([['Notas', 'Algo']])).toBeNull();
    expect(findHeader([[null, 'Numero Serie', 'Estatus Final']])?.columns).toEqual({ serial: 1, status: 2 });
  });
});

describe('Excel import', () => {
  it('reads the workshop file: model from the sheet name, statuses, notes and dates', async () => {
    const file = await workshopFile({
      LHG: [
        [
          new Date(Date.UTC(2026, 9, 27)),
          'Los Mochis',
          'he 1a2b3c4d5e',
          'Reciclaje electronico',
          'Recuperado',
          'Cambio de eliminador',
        ],
        [
          new Date(Date.UTC(2026, 9, 28)),
          'Culiacán',
          'HE0000000001',
          'Reciclaje electronico',
          'Recuperado',
          null,
        ],
        [new Date(Date.UTC(2026, 9, 28)), null, null, 'Reciclaje electronico', 'Recuperado', null],
        [new Date(Date.UTC(2026, 9, 29)), 'Mazatlán', 'HE9999999999', 'Dañado', 'Tirado', null],
        [null, null, 'HE1A2B3C4D5E', null, 'Dañado', null],
      ],
      ManBox: [[new Date(Date.UTC(2026, 9, 27)), null, 'MB123456', null, 'Recuperado', null]],
      Vacía: [],
    });
    expect(looksLikeXlsx(file)).toBe(true);

    const { sheets, rows } = extractRows(await readWorkbook(file), { timeZone: TZ, now: NOW });
    expect(sheets.map((s) => [s.name, s.headerRow, s.rows])).toEqual([
      ['LHG', 3, 5],
      ['ManBox', 3, 1],
      ['Vacía', 3, 0],
    ]);
    expect(sheets[0]!.columns.serial).toBe('Numero Serie');

    const resolved = resolveRows(rows, ctx);
    expect(resolved.map((r) => [r.row, r.result])).toEqual([
      [4, 'NEW'],
      [5, 'EXISTS'],
      [6, 'SKIPPED'],
      [7, 'ERROR'],
      [8, 'ERROR'],
      [4, 'ERROR'],
    ]);
    const first = resolved[0]!;
    expect(first).toMatchObject({
      serial: 'HE1A2B3C4D5E',
      model: 'MikroTik LHG 5',
      modelId: 'lhg',
      branchId: 'lmm',
      status: 'RECOVERED',
      date: '2026-10-27T19:00:00.000Z',
      notes: 'Estatus inicial: Reciclaje electronico. Cambio de eliminador',
    });
    expect(resolved[3]!.message).toMatch(/Estado desconocido: "Tirado".*Sucursal "Mazatlán" no existe/);
    expect(resolved[4]!.message).toMatch(/repetido en el archivo \(hoja LHG, fila 4\)/);
    expect(resolved[5]!.message).toMatch(/Modelo "ManBox" no está en el catálogo/);
    expect(summarize(resolved)).toEqual({ NEW: 1, EXISTS: 1, ERROR: 3, SKIPPED: 1 });
  });

  it('reads NetStock’s own export (brand/model columns) and uses the provisional serial for a MAC alone', () => {
    const { rows } = extractRows(
      [
        {
          name: 'Equipos',
          rows: [
            ['Fecha', 'Sucursal', 'Marca', 'Modelo', 'Serial', 'MAC', 'Estado', 'Notas'],
            [
              '2026-11-02',
              'CLN',
              'Cdata',
              'ONU genérica',
              'CDTC0001',
              'E0-67-B3-00-11-22',
              'Dañado',
              'LOS en rojo',
            ],
            [null, null, 'MikroTik', 'RB951', null, '48:8F:5A:00:00:01', 'Recuperado', null],
            [null, null, 'MikroTik', 'RB951', 'X1', 'no-es-mac', 'Recuperado', null],
          ],
        },
      ],
      { timeZone: TZ, now: NOW },
    );
    const [onu, router, bad] = resolveRows(rows, ctx);
    expect(onu).toMatchObject({
      result: 'NEW',
      branchId: 'cln',
      mac: 'E0:67:B3:00:11:22',
      model: 'Cdata ONU genérica',
    });
    expect(router).toMatchObject({
      result: 'NEW',
      serial: 'SIN-SN-488F5A000001',
      modelId: 'rb951',
      date: null,
    });
    expect(router!.message).toMatch(/serial provisional/);
    expect(bad!.result).toBe('ERROR');
    expect(bad!.message).toMatch(/MAC inválida.*Serial inválido|Serial inválido.*MAC inválida/);
  });

  it('rejects dates in the future', () => {
    const { rows } = extractRows(
      [
        {
          name: 'LHG',
          rows: [
            ['Numero Serie', 'Fecha', 'Estado'],
            ['HE1', '01/01/2027', 'Recuperado'],
          ],
        },
      ],
      { timeZone: TZ, now: NOW },
    );
    expect(resolveRows(rows, ctx)[0]!.message).toMatch(/futuro/);
  });

  it('refuses files that are not .xlsx', () => {
    expect(looksLikeXlsx(Buffer.from('Numero Serie,Estado\nHE1,Recuperado'))).toBe(false);
  });
});
