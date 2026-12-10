/**
 * Excel import, pure part: reads the workbook into rows, recognizes the columns by their titles and
 * turns each row into a device candidate. Nothing here touches the database, so every rule is unit
 * tested; ImportService adds the catalog, branches and existing serials and saves the result.
 *
 * The workshop's sheet ("Recuperación de equipos de red.xlsx") has one sheet per model (LHG, RB4011,
 * ManBox…) with the columns Fecha revisión, Sucursal Origen, Numero Serie, Estatus Inicial,
 * Estatus Final and Observaciones. NetStock's own export (Fecha, Sucursal, Marca, Modelo, Serial,
 * MAC, Estado, Notas) is recognized too, so an exported file can be loaded back.
 */
import ExcelJS from 'exceljs';
import {
  DeviceStatus,
  matchCatalog,
  normalizeMac,
  normalizeSerial,
  placeholderSerial,
  type CatalogBrand,
  type ImportRowDto,
  type ImportRowResult,
  type ImportSheetDto,
} from '@netstock/shared';
import { zoneOffsetMs } from '../common/time.js';

/** Rows with data per file; a bigger sheet should be split. */
export const IMPORT_MAX_ROWS = 5000;
/** The title row must appear within the first rows of a sheet (the template has two title lines). */
const HEADER_SEARCH_ROWS = 15;
const NOTES_MAX = 1000;
const DAY_MS = 86_400_000;

export type ImportField =
  'date' | 'branch' | 'serial' | 'mac' | 'gponSn' | 'brand' | 'model' | 'statusInitial' | 'status' | 'notes';

/** Lowercase, no accents, letters and digits only: "Fecha revisión" → "fecharevision". */
export const comparable = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');

/** Column titles recognized for each field (already in comparable form). */
const HEADERS: Record<ImportField, string[]> = {
  date: ['fecha', 'fecharevision', 'fechaderevision', 'fecharegistro', 'fechaderegistro'],
  branch: ['sucursal', 'sucursalorigen', 'sucursaldeorigen', 'origen'],
  serial: ['serial', 'numeroserie', 'numerodeserie', 'noserie', 'nodeserie', 'numserie', 'sn', 'ns', 'serie'],
  mac: ['mac', 'direccionmac', 'macaddress'],
  gponSn: ['gponsn', 'gpon', 'snpon', 'gponserial'],
  brand: ['marca'],
  model: ['modelo'],
  statusInitial: ['estatusinicial', 'estadoinicial'],
  status: ['estatusfinal', 'estadofinal', 'estatus', 'estado'],
  notes: ['observaciones', 'observacion', 'notas', 'nota', 'comentarios'],
};

/** Status text as written in the sheet (or as NetStock exports it) → status. Order matters. */
const STATUS_WORDS: Array<[DeviceStatus, string[]]> = [
  [DeviceStatus.NEEDS_NETINSTALL, ['netinstall']],
  [DeviceStatus.E_WASTE, ['recicl', 'chatarra', 'desecho', 'ewaste', 'scrap', 'dadodebaja']],
  [DeviceStatus.NO_POWER, ['noenciende', 'noprende', 'sinenergia', 'nopower', 'muerto']],
  // Negations first: "No funciona" must not read as "funciona".
  [DeviceStatus.DAMAGED, ['nofunciona', 'norecuper', 'noreparad', 'sinreparar']],
  [DeviceStatus.RECOVERED, ['recuperad', 'recovered', 'funcional', 'funciona', 'reparad']],
  [DeviceStatus.DAMAGED, ['danad', 'damaged', 'falla', 'malo', 'mala', 'descompuest']],
];
/** Whole-word statuses too short or too common to search inside other words. */
const STATUS_EXACT: Record<string, DeviceStatus> = {
  ok: DeviceStatus.RECOVERED,
  bien: DeviceStatus.RECOVERED,
  baja: DeviceStatus.E_WASTE,
};

export function parseStatus(text: string | null): DeviceStatus | null {
  if (!text) return null;
  const c = comparable(text);
  if (!c) return null;
  const exact = Object.values(DeviceStatus).find((s) => comparable(s) === c) ?? STATUS_EXACT[c];
  if (exact) return exact;
  return STATUS_WORDS.find(([, words]) => words.some((w) => c.includes(w)))?.[0] ?? null;
}

// ---------- Workbook → raw cells ----------

export type Cell = string | number | boolean | Date | null;

export interface RawSheet {
  name: string;
  /** rows[i] is Excel row i + 1; cells[j] is column j + 1. */
  rows: Cell[][];
}

/** Rich text, hyperlinks, formulas and errors reduced to the value a person sees. */
export function cellValue(value: ExcelJS.CellValue): Cell {
  if (value === null || value === undefined) return null;
  if (value instanceof Date || typeof value !== 'object') return value;
  if ('richText' in value) return value.richText.map((r) => r.text).join('');
  if ('text' in value && typeof value.text === 'string') return value.text;
  if ('result' in value) return cellValue(value.result as ExcelJS.CellValue);
  if ('error' in value) return null;
  return null;
}

/** .xlsx files are ZIP archives: anything else (old .xls, CSV, a renamed image) is rejected early. */
export const looksLikeXlsx = (buf: Buffer) =>
  buf.length > 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;

export async function readWorkbook(buffer: Buffer): Promise<RawSheet[]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return workbook.worksheets.map((ws) => {
    const rows: Cell[][] = [];
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      const cells: Cell[] = [];
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        cells[col - 1] = cellValue(cell.value);
      });
      rows[rowNumber - 1] = cells;
    });
    return { name: ws.name, rows };
  });
}

// ---------- Raw cells → candidate rows ----------

export interface ParsedRow {
  sheet: string;
  row: number;
  serial: string | null;
  /** True when the serial is the provisional SIN-SN-<MAC>. */
  placeholder: boolean;
  mac: string | null;
  gponSn: string | null;
  brandText: string | null;
  /** Model column, or the sheet name when there is none. */
  modelText: string | null;
  branchText: string | null;
  status: DeviceStatus | null;
  /** Instant of the record; null = now. */
  date: Date | null;
  notes: string | null;
  /** Problems found while reading the row (bad MAC, unknown status…). */
  errors: string[];
}

const text = (cell: Cell | undefined): string | null => {
  if (cell === null || cell === undefined) return null;
  if (cell instanceof Date) return cell.toISOString();
  const s = String(cell).replace(/\s+/g, ' ').trim();
  return s === '' ? null : s;
};

/** Finds the title row: the first one where a serial-like column and at least one more are recognized. */
export function findHeader(
  rows: Cell[][],
): { row: number; columns: Partial<Record<ImportField, number>>; titles: Record<string, string> } | null {
  for (let i = 0; i < Math.min(rows.length, HEADER_SEARCH_ROWS); i++) {
    const cells = rows[i] ?? [];
    const columns: Partial<Record<ImportField, number>> = {};
    const titles: Record<string, string> = {};
    cells.forEach((cell, col) => {
      const title = text(cell);
      if (!title || title.length > 40) return;
      const c = comparable(title);
      const field = (Object.keys(HEADERS) as ImportField[]).find(
        (f) => columns[f] === undefined && HEADERS[f].includes(c),
      );
      if (field) {
        columns[field] = col;
        titles[field] = title;
      }
    });
    const recognized = Object.keys(columns).length;
    if ((columns.serial !== undefined || columns.mac !== undefined) && recognized >= 2) {
      return { row: i, columns, titles };
    }
  }
  return null;
}

/**
 * Excel dates carry no zone: a cell that says 27/10/2026 means that day in the workshop.
 * Dates without a time are placed at noon local time so they never slide into the next or previous day.
 */
export function parseDate(cell: Cell | undefined, timeZone: string): Date | null | 'invalid' {
  if (cell === null || cell === undefined || cell === '') return null;
  let y: number, m: number, d: number;
  let hh = 12,
    mm = 0,
    ss = 0;
  if (cell instanceof Date) {
    [y, m, d] = [cell.getUTCFullYear(), cell.getUTCMonth() + 1, cell.getUTCDate()];
    const hasTime = cell.getUTCHours() || cell.getUTCMinutes() || cell.getUTCSeconds();
    if (hasTime) [hh, mm, ss] = [cell.getUTCHours(), cell.getUTCMinutes(), cell.getUTCSeconds()];
  } else if (typeof cell === 'number') {
    // A date cell without date formatting: days since 1899-12-30.
    if (cell < 20_000 || cell > 80_000) return 'invalid';
    const asUtc = new Date(Math.round((cell - 25_569) * DAY_MS));
    return parseDate(asUtc, timeZone);
  } else {
    const s = String(cell).trim();
    const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
    const ymd = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (dmy) [d, m, y] = [Number(dmy[1]), Number(dmy[2]), Number(dmy[3])];
    else if (ymd) [y, m, d] = [Number(ymd[1]), Number(ymd[2]), Number(ymd[3])];
    else return 'invalid';
    if (y < 100) y += 2000;
  }
  const wallClock = Date.UTC(y, m - 1, d, hh, mm, ss);
  const check = new Date(wallClock);
  if (check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d || y < 2000 || y > 2100) return 'invalid';
  return new Date(wallClock - zoneOffsetMs(new Date(wallClock), timeZone));
}

/** Reads every sheet into candidate rows. Sheets without a recognizable title row are reported and ignored. */
export function extractRows(
  sheets: RawSheet[],
  opts: { timeZone: string; now?: Date },
): { sheets: ImportSheetDto[]; rows: ParsedRow[] } {
  const now = opts.now ?? new Date();
  const sheetInfo: ImportSheetDto[] = [];
  const rows: ParsedRow[] = [];

  for (const sheet of sheets) {
    const header = findHeader(sheet.rows);
    if (!header) {
      const hasData = sheet.rows.some((r) => r?.some((c) => text(c)));
      sheetInfo.push({
        name: sheet.name,
        headerRow: null,
        columns: {},
        rows: 0,
        message: hasData
          ? 'No se encontró la fila de títulos (debe tener una columna "Numero Serie" o "Serial")'
          : 'Hoja vacía',
      });
      continue;
    }

    const col = (cells: Cell[], field: ImportField) =>
      header.columns[field] === undefined ? undefined : cells[header.columns[field]];
    let count = 0;

    for (let i = header.row + 1; i < sheet.rows.length; i++) {
      const cells = sheet.rows[i];
      if (!cells || !cells.some((c) => text(c))) continue;
      count++;
      const errors: string[] = [];

      const rawSerial = text(col(cells, 'serial'));
      const rawMac = text(col(cells, 'mac'));
      const mac = rawMac ? normalizeMac(rawMac) : null;
      if (rawMac && !mac) errors.push(`MAC inválida: "${rawMac}"`);

      let serial: string | null = rawSerial ? normalizeSerial(rawSerial) : null;
      let placeholder = false;
      if (serial && (serial.length < 3 || serial.length > 64)) {
        errors.push(`Serial inválido: "${rawSerial}" (de 3 a 64 caracteres)`);
      }
      if (!serial && mac) {
        serial = placeholderSerial(mac);
        placeholder = true;
      }

      const rawGpon = text(col(cells, 'gponSn'));
      const initialText = text(col(cells, 'statusInitial'));
      const finalText = text(col(cells, 'status'));
      const statusText = finalText ?? initialText;
      const status = parseStatus(statusText);
      if (statusText && !status) errors.push(`Estado desconocido: "${statusText}"`);
      const initial = parseStatus(initialText);

      const date = parseDate(col(cells, 'date'), opts.timeZone);
      if (date === 'invalid') errors.push(`Fecha inválida: "${text(col(cells, 'date'))}"`);
      else if (date && date.getTime() > now.getTime() + DAY_MS) errors.push('La fecha está en el futuro');

      const notes = [
        finalText && initialText && initial !== status ? `Estatus inicial: ${initialText}` : null,
        text(col(cells, 'notes')),
      ]
        .filter(Boolean)
        .join('. ');

      rows.push({
        sheet: sheet.name,
        row: i + 1,
        serial,
        placeholder,
        mac,
        gponSn: rawGpon ? normalizeSerial(rawGpon).slice(0, 64) : null,
        brandText: text(col(cells, 'brand')),
        modelText: text(col(cells, 'model')) ?? sheet.name.trim(),
        branchText: text(col(cells, 'branch')),
        status,
        date: date === 'invalid' ? null : date,
        notes: notes ? notes.slice(0, NOTES_MAX) : null,
        errors,
      });
    }

    sheetInfo.push({
      name: sheet.name,
      headerRow: header.row + 1,
      columns: header.titles,
      rows: count,
      message: null,
    });
  }
  return { sheets: sheetInfo, rows };
}

// ---------- Candidate rows → preview ----------

export interface ImportContext {
  brands: CatalogBrand[];
  branches: Array<{ id: string; name: string; code: string }>;
  /** Branch for rows that do not say one. */
  defaultBranchId: string;
  /** Serials already registered (normalized). */
  existingSerials: Set<string>;
}

export interface ResolvedRow extends ImportRowDto {
  modelId: string | null;
  branchId: string | null;
  gponSn: string | null;
  dateValue: Date | null;
}

function findBranch(branches: ImportContext['branches'], value: string) {
  const c = comparable(value);
  return (
    branches.find((b) => comparable(b.name) === c || comparable(b.code) === c) ??
    branches.find((b) => c.length >= 3 && (comparable(b.name).includes(c) || c.includes(comparable(b.name))))
  );
}

/** Decides what happens to each row: create it, leave it (already registered), skip it or reject it. */
export function resolveRows(rows: ParsedRow[], ctx: ImportContext): ResolvedRow[] {
  const modelNames = new Map(
    ctx.brands.flatMap((b) => b.models.map((m) => [m.id, `${b.name} ${m.name}`] as const)),
  );
  const branchNames = new Map(ctx.branches.map((b) => [b.id, b.name]));
  const seen = new Map<string, ParsedRow>();

  return rows.map((r) => {
    const errors = [...r.errors];
    const match = matchCatalog(ctx.brands, r.brandText, r.modelText);
    if (!match.modelId) {
      const what = [r.brandText, r.modelText].filter(Boolean).join(' ');
      errors.push(
        `Modelo "${what}" no está en el catálogo: agrégalo, o agrégalo como alias, en Admin → Catálogo`,
      );
    }

    let branchId: string | null = ctx.defaultBranchId;
    if (r.branchText) {
      branchId = findBranch(ctx.branches, r.branchText)?.id ?? null;
      if (!branchId) errors.push(`Sucursal "${r.branchText}" no existe: agrégala en Admin → Sucursales`);
    }
    if (!r.status) errors.push('Falta el estado (Estatus Final o Estatus Inicial)');

    let result: ImportRowResult = 'NEW';
    let message: string | null = null;
    if (!r.serial) {
      result = 'SKIPPED';
      message = 'Sin número de serie ni MAC';
    } else if (seen.has(r.serial)) {
      const first = seen.get(r.serial)!;
      result = 'ERROR';
      message = `Serial repetido en el archivo (hoja ${first.sheet}, fila ${first.row})`;
    } else if (ctx.existingSerials.has(r.serial)) {
      result = 'EXISTS';
      message = 'Ya está registrado: se deja como está';
    } else if (errors.length) {
      result = 'ERROR';
      message = errors.join('. ');
    } else if (r.placeholder) {
      message = 'Sin serial: se registra con serial provisional por la MAC';
    }
    if (r.serial && !seen.has(r.serial)) seen.set(r.serial, r);

    return {
      sheet: r.sheet,
      row: r.row,
      serial: r.serial,
      mac: r.mac,
      model: match.modelId ? (modelNames.get(match.modelId) ?? null) : r.modelText,
      branch: branchId ? (branchNames.get(branchId) ?? null) : r.branchText,
      status: r.status,
      date: r.date?.toISOString() ?? null,
      notes: r.notes,
      result,
      message,
      modelId: match.modelId,
      branchId,
      gponSn: r.gponSn,
      dateValue: r.date,
    };
  });
}

export function summarize(rows: Array<{ result: ImportRowResult }>): Record<ImportRowResult, number> {
  const summary: Record<ImportRowResult, number> = { NEW: 0, EXISTS: 0, ERROR: 0, SKIPPED: 0 };
  for (const r of rows) summary[r.result]++;
  return summary;
}
