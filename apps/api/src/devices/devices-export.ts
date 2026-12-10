import { Inject, Injectable, PayloadTooLargeException } from '@nestjs/common';
import { SOURCE_LABELS, STATUS_LABELS, type DeviceFiltersQuery } from '@netstock/shared';
import ExcelJS from 'exceljs';
import { ENV, type Env } from '../config/env.js';
import { localDate, toWallClock } from '../common/time.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { deviceInclude } from './device.mapper.js';
import { buildDeviceWhere } from './devices.service.js';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Enough for years of a single workshop; beyond this the filters should be narrower. */
export const EXPORT_LIMIT = 50_000;

export interface ExportRow {
  createdAt: Date;
  branch: string;
  brand: string;
  model: string;
  serial: string;
  mac: string | null;
  status: string;
  source: string;
  technician: string;
  notes: string | null;
}

const COLUMNS: Array<{ header: string; key: keyof ExportRow; min: number; max: number }> = [
  { header: 'Fecha', key: 'createdAt', min: 17, max: 17 },
  { header: 'Sucursal', key: 'branch', min: 10, max: 24 },
  { header: 'Marca', key: 'brand', min: 8, max: 20 },
  { header: 'Modelo', key: 'model', min: 8, max: 28 },
  { header: 'Serial', key: 'serial', min: 10, max: 28 },
  { header: 'MAC', key: 'mac', min: 19, max: 19 },
  { header: 'Estado', key: 'status', min: 10, max: 22 },
  { header: 'Origen', key: 'source', min: 10, max: 18 },
  { header: 'Técnico', key: 'technician', min: 10, max: 28 },
  { header: 'Notas', key: 'notes', min: 10, max: 60 },
];

/** Builds the .xlsx: bold header, auto filter, frozen header row and widths sized to the content. */
export async function buildDevicesWorkbook(rows: ExportRow[], timeZone: string): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NetStock';
  workbook.created = new Date();
  const sheet = workbook.addWorksheet('Equipos', { views: [{ state: 'frozen', ySplit: 1 }] });

  sheet.columns = COLUMNS.map(({ header, key }) => ({ header, key }));
  for (const row of rows) {
    // Excel dates have no zone: write the branch's wall-clock time so it reads as on the web.
    sheet.addRow({ ...row, createdAt: toWallClock(row.createdAt, timeZone) });
  }

  sheet.getRow(1).font = { bold: true };
  sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
  sheet.getColumn('createdAt').numFmt = 'dd/mm/yyyy hh:mm';
  sheet.getColumn('notes').alignment = { wrapText: true, vertical: 'top' };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };

  for (const { key, header, min, max } of COLUMNS) {
    const longest = rows.reduce((len, row) => {
      const value = row[key];
      return value instanceof Date ? len : Math.max(len, String(value ?? '').length);
    }, header.length);
    sheet.getColumn(key).width = Math.min(max, Math.max(min, longest + 2));
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** "agent:Banco LMM" → "Agente: Banco LMM" */
export const actorLabelText = (label: string | null | undefined) =>
  label?.startsWith('agent:') ? `Agente: ${label.slice('agent:'.length)}` : (label ?? '');

@Injectable()
export class DevicesExportService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async export(filters: DeviceFiltersQuery): Promise<{ buffer: Buffer; filename: string; count: number }> {
    const devices = await this.prisma.device.findMany({
      where: buildDeviceWhere(filters),
      include: {
        ...deviceInclude,
        // Who registered it when it was not a logged-in user (the agent).
        events: { where: { type: 'CREATED' }, select: { actorLabel: true }, take: 1 },
      },
      orderBy: { createdAt: 'desc' },
      take: EXPORT_LIMIT + 1,
    });
    if (devices.length > EXPORT_LIMIT) {
      throw new PayloadTooLargeException({
        statusCode: 413,
        code: 'EXPORT_TOO_LARGE',
        message: `Son más de ${EXPORT_LIMIT.toLocaleString('es-MX')} equipos: acota los filtros (fechas o sucursal)`,
      });
    }

    const rows: ExportRow[] = devices.map((d) => ({
      createdAt: d.createdAt,
      branch: d.branch.name,
      brand: d.model.brand.name,
      model: d.model.name,
      serial: d.serial,
      mac: d.mac,
      status: STATUS_LABELS[d.status],
      source: SOURCE_LABELS[d.source],
      technician: d.createdBy?.name ?? actorLabelText(d.events[0]?.actorLabel),
      notes: d.notes,
    }));
    const buffer = await buildDevicesWorkbook(rows, this.env.APP_TIME_ZONE);
    const filename = `netstock-equipos-${localDate(new Date(), this.env.APP_TIME_ZONE)}.xlsx`;
    return { buffer, filename, count: rows.length };
  }
}
