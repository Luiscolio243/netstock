/**
 * Excel import, pure part: reads the workbook into rows, recognizes the columns by their titles and
 * turns each row into a device candidate. Nothing here touches the database, so every rule is unit
 * tested; ImportService adds the catalog, branches and existing serials and saves the result.
 *
 * Formats seen in the workshop:
 * - "Recuperación de equipos de red.xlsx": one sheet per MikroTik model (LHG 5, RB941-2nD…) with Fecha
 *   revisión, Sucursal Origen, Numero Serie, Estatus Inicial, Estatus Final and Observaciones (which
 *   sometimes carries the ether1 MAC as "E01 AA:BB:…").
 * - "Revision de ONU.xlsx": one sheet per day named "2026-12-01" with Sucursal, Marca ONU, MAC Addres,
 *   # Serie, PON S/N, Potencia recibida, Observaciones and Estatus.
 * NetStock's own export (Fecha, Sucursal, Marca, Modelo, Serial, MAC, Estado, Notas) is recognized
 * too, so an exported file can be loaded back.
 */
import ExcelJS from 'exceljs';
import {
  DeviceStatus,
  STATUS_LABELS,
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
  | 'date'
  | 'branch'
  | 'serial'
  | 'mac'
  | 'gponSn'
  | 'brand'
  | 'model'
  | 'statusInitial'
  | 'status'
  | 'notes'
  | 'power';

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
  mac: ['mac', 'direccionmac', 'macaddress', 'macaddres', 'macadress', 'macaddr'],
  gponSn: ['gponsn', 'gpon', 'snpon', 'gponserial', 'ponsn', 'ponserial'],
  brand: ['marca', 'marcaonu', 'marcadelequipo', 'fabricante'],
  model: ['modelo'],
  statusInitial: ['estatusinicial', 'estadoinicial'],
  status: ['estatusfinal', 'estadofinal', 'estatus', 'estado'],
  notes: ['observaciones', 'observacion', 'notas', 'nota', 'comentarios'],
  /** ONU received optical power, kept in the notes. */
  power: ['potencia', 'potenciarecibida', 'potenciarecibidadbm', 'potenciadbm', 'potenciarx', 'rx'],
};

/** Status text as written in the sheet (or as NetStock exports it) → status. Order matters. */
const STATUS_WORDS: Array<[DeviceStatus, string[]]> = [
  [DeviceStatus.NEEDS_NETINSTALL, ['netinstall']],
  [DeviceStatus.E_WASTE, ['recicl', 'chatarra', 'desecho', 'ewaste', 'scrap', 'dadodebaja']],
  [DeviceStatus.NO_POWER, ['noenciende', 'noprende', 'sinenergia', 'nopower', 'muerto']],
  // Negations first: "No funciona" must not read as "funciona".
  [DeviceStatus.DAMAGED, ['nofunciona', 'norecuper', 'noreparad', 'sinreparar']],
  // Parts donors never go back to a customer.
  [DeviceStatus.E_WASTE, ['piezas', 'refaccion']],
  // Not decided yet: "En evaluación", "A reparación", "Pendiente".
  [
    DeviceStatus.IN_REVIEW,
    ['evaluacion', 'evaluar', 'revision', 'revisar', 'pendiente', 'reparacion', 'porreparar', 'areparar'],
  ],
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
  /** Things the importer assumed, shown next to a NEW row ("Sin estatus: En revisión"). */
  warnings: string[];
}

const MAC_IN_TEXT = /\b[0-9a-f]{2}(?:[:-][0-9a-f]{2}){5}\b/i;
/** Sheet names that say nothing about the model ("Hoja1", "Sheet2"). */
const GENERIC_SHEET = /^(hoja|sheet|libro|tabla)\s*\d*$/i;

/** "Reciclaje" and "Reciclaje electrónico" say the same; "Para piezas" and "Reciclaje electrónico" do not. */
const sameWords = (a: string, b: string) => {
  const [x, y] = [comparable(a), comparable(b)];
  return x.includes(y) || y.includes(x);
};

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
    // Without a date column, a sheet named like a day ("2026-12-01") dates its rows; otherwise the
    // sheet name is the model ("LHG 5"), unless it is a generic "Hoja1".
    const sheetName = sheet.name.trim();
    const sheetDate = header.columns.date === undefined ? parseDate(sheetName, opts.timeZone) : null;
    const sheetIsDate = sheetDate instanceof Date;
    const sheetModel = sheetIsDate || GENERIC_SHEET.test(sheetName) ? null : sheetName;
    let count = 0;

    for (let i = header.row + 1; i < sheet.rows.length; i++) {
      const cells = sheet.rows[i];
      if (!cells || !cells.some((c) => text(c))) continue;
      count++;
      const errors: string[] = [];
      const warnings: string[] = [];
      const noteText = text(col(cells, 'notes'));

      const rawSerial = text(col(cells, 'serial'));
      const rawMac = text(col(cells, 'mac'));
      let mac = rawMac ? normalizeMac(rawMac) : null;
      if (rawMac && !mac) errors.push(`MAC inválida: "${rawMac}"`);
      if (!rawMac && noteText) {
        // "E01 74:4D:28:00:12:34 · REVISAR…": the ether1 MAC written in the notes.
        const found = MAC_IN_TEXT.exec(noteText);
        mac = found ? normalizeMac(found[0]) : null;
        if (mac) warnings.push('MAC tomada de Observaciones');
      }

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
      let status = parseStatus(statusText);
      if (statusText && !status) errors.push(`Estado desconocido: "${statusText}"`);
      if (!statusText) {
        status = DeviceStatus.IN_REVIEW;
        warnings.push('Sin estatus: se registra En revisión');
      }
      const initial = parseStatus(initialText);

      const date = sheetIsDate ? sheetDate : parseDate(col(cells, 'date'), opts.timeZone);
      if (date === 'invalid') errors.push(`Fecha inválida: "${text(col(cells, 'date'))}"`);
      else if (date && date.getTime() > now.getTime() + DAY_MS) errors.push('La fecha está en el futuro');

      const power = text(col(cells, 'power'));
      const notes = [
        finalText && initialText && initial !== status ? `Estatus inicial: ${initialText}` : null,
        // Keep the original word when it was mapped to a broader status ("Para piezas" → Reciclaje).
        statusText && status && !sameWords(statusText, STATUS_LABELS[status])
          ? `Estatus en el Excel: ${statusText}`
          : null,
        noteText,
        power && /\d/.test(power) ? `Potencia recibida: ${power}` : null,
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
        modelText: text(col(cells, 'model')) ?? sheetModel,
        branchText: text(col(cells, 'branch')),
        status,
        date: date === 'invalid' ? null : date,
        notes: notes ? notes.slice(0, NOTES_MAX) : null,
        errors,
        warnings,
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
  /** Brand where models missing from the catalog are created; null = such rows are errors. */
  createModelsIn?: { id: string; name: string } | null;
}

export interface ResolvedRow extends ImportRowDto {
  modelId: string | null;
  /** Model to create in createModelsIn before saving the row (name as first written in the file). */
  newModel: string | null;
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

/**
 * Catalog lookup for imports. Unlike the AI label reader it does not accept partial names: a sheet
 * called "LHG 5 ac" or "RB941-2nD-TC" is a different model from "LHG 5" or "RB941-2nD", so only the
 * exact name or an alias counts (ignoring case, spaces, dashes and accents: "Disc5nD" = "Disc-5nD").
 * A brand with a single model (the generic ONUs) needs no model text.
 */
export function findModel(
  brands: CatalogBrand[],
  brandText: string | null,
  modelText: string | null,
): { brand: CatalogBrand | null; modelId: string | null } {
  const b = brandText ? comparable(brandText) : '';
  const brand = b
    ? (brands.find((x) => comparable(x.name) === b) ??
      brands.find(
        (x) => b.length >= 3 && (b.includes(comparable(x.name)) || comparable(x.name).includes(b)),
      ) ??
      null)
    : null;
  if (brandText && !brand) return { brand: null, modelId: null };

  const m = modelText ? comparable(modelText) : '';
  if (m) {
    const hits = (brand ? [brand] : brands).flatMap((x) =>
      x.models
        .filter((model) => [model.name, ...model.aliases].some((n) => comparable(n) === m))
        .map((model) => ({ brand: x, model })),
    );
    // The same name under two brands is ambiguous without a Marca column.
    if (hits.length === 1) return { brand: hits[0].brand, modelId: hits[0].model.id };
    return { brand, modelId: null };
  }
  return { brand, modelId: brand?.models.length === 1 ? brand.models[0].id : null };
}

/** Decides what happens to each row: create it, leave it (already registered), skip it or reject it. */
export function resolveRows(rows: ParsedRow[], ctx: ImportContext): ResolvedRow[] {
  const modelNames = new Map(
    ctx.brands.flatMap((b) => b.models.map((m) => [m.id, `${b.name} ${m.name}`] as const)),
  );
  const branchNames = new Map(ctx.branches.map((b) => [b.id, b.name]));
  const seen = new Map<string, ParsedRow>();
  /** comparable(model text) → name of the model to create, so "Disc-5nD" and "Disc5nD" become one. */
  const newModels = new Map<string, string>();
  const target = ctx.createModelsIn ?? null;

  return rows.map((r) => {
    const errors = [...r.errors];
    const warnings = [...r.warnings];
    const match = findModel(ctx.brands, r.brandText, r.modelText);
    let newModel: string | null = null;
    if (!match.modelId) {
      const what = [r.brandText, r.modelText].filter(Boolean).join(' ');
      if (r.brandText && !match.brand) {
        errors.push(`Marca "${r.brandText}" no está en el catálogo: agrégala en Admin → Catálogo`);
      } else if (!r.modelText) {
        errors.push(
          match.brand
            ? `Falta el modelo: ${match.brand.name} tiene varios modelos y la fila no dice cuál`
            : 'Falta el modelo: agrega una columna Modelo o pon el modelo como nombre de la hoja',
        );
      } else if (target && (!match.brand || match.brand.id === target.id)) {
        const key = comparable(r.modelText);
        if (!newModels.has(key)) newModels.set(key, r.modelText.trim().slice(0, 80));
        newModel = newModels.get(key)!;
        warnings.push(`Modelo nuevo: se agrega "${newModel}" a ${target.name} en el catálogo`);
      } else {
        errors.push(
          `Modelo "${what}" no está en el catálogo: agrégalo, o agrégalo como alias, en Admin → Catálogo`,
        );
      }
    }

    let branchId: string | null = ctx.defaultBranchId;
    if (r.branchText) {
      branchId = findBranch(ctx.branches, r.branchText)?.id ?? null;
      if (!branchId) errors.push(`Sucursal "${r.branchText}" no existe: agrégala en Admin → Sucursales`);
    }
    if (!r.status) errors.push('Falta el estado (Estatus Final o Estatus Inicial)');
    if (r.placeholder) warnings.push('Sin serial: se registra con serial provisional por la MAC');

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
    } else if (warnings.length) {
      message = warnings.join('. ');
    }
    if (r.serial && !seen.has(r.serial)) seen.set(r.serial, r);

    let model: string | null = r.modelText;
    if (match.modelId) model = modelNames.get(match.modelId) ?? null;
    else if (newModel && target) model = `${target.name} ${newModel}`;

    return {
      sheet: r.sheet,
      row: r.row,
      serial: r.serial,
      mac: r.mac,
      model,
      branch: branchId ? (branchNames.get(branchId) ?? null) : r.branchText,
      status: r.status,
      date: r.date?.toISOString() ?? null,
      notes: r.notes,
      result,
      message,
      modelId: match.modelId,
      newModel: result === 'NEW' ? newModel : null,
      branchId,
      gponSn: r.gponSn,
      dateValue: r.date,
    };
  });
}

/** Distinct models a set of rows would create, in the order they first appear. */
export const modelsToCreate = (rows: ResolvedRow[]) => [
  ...new Set(rows.flatMap((r) => (r.result === 'NEW' && r.newModel ? [r.newModel] : []))),
];

export function summarize(rows: Array<{ result: ImportRowResult }>): Record<ImportRowResult, number> {
  const summary: Record<ImportRowResult, number> = { NEW: 0, EXISTS: 0, ERROR: 0, SKIPPED: 0 };
  for (const r of rows) summary[r.result]++;
  return summary;
}
