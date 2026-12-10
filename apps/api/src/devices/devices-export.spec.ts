import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { actorLabelText, buildDevicesWorkbook } from './devices-export.js';

describe('buildDevicesWorkbook', () => {
  it('writes the columns, bold header, filter and local dates', async () => {
    const buffer = await buildDevicesWorkbook(
      [
        {
          createdAt: new Date('2026-12-10T01:00:00Z'),
          branch: 'Los Mochis',
          brand: 'MikroTik',
          model: 'LHG 5',
          serial: 'HD208A1B2C3',
          mac: '48:8F:5A:01:02:03',
          status: 'Recuperado',
          source: 'Agente MikroTik',
          technician: 'Agente: Banco LMM',
          notes: '=HYPERLINK("x") texto, no fórmula',
        },
      ],
      'America/Mazatlan',
    );

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    const sheet = workbook.getWorksheet('Equipos')!;

    expect(sheet.getRow(1).values).toEqual([
      undefined,
      'Fecha',
      'Sucursal',
      'Marca',
      'Modelo',
      'Serial',
      'MAC',
      'Estado',
      'Origen',
      'Técnico',
      'Notas',
    ]);
    expect(sheet.getRow(1).font?.bold).toBe(true);
    expect(sheet.autoFilter).toBeTruthy();
    const date = sheet.getCell('A2').value as Date;
    expect(date.toISOString()).toBe('2026-12-09T18:00:00.000Z'); // 6 p.m. wall clock in Los Mochis
    expect(sheet.getCell('J2').type).toBe(ExcelJS.ValueType.String);
    expect(sheet.getColumn(5).width).toBeGreaterThanOrEqual('HD208A1B2C3'.length);
  });

  it('names the agent as the technician', () => {
    expect(actorLabelText('agent:Banco LMM')).toBe('Agente: Banco LMM');
    expect(actorLabelText(null)).toBe('');
  });
});
