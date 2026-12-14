import type { CaptureSource, DeviceStatus, DeviceType, EventType, Role } from './enums.js';

/** Response shapes returned by the API (dates are ISO strings over the wire). */

export interface UserDto {
  id: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  branchId: string | null;
  branch?: BranchDto | null;
  lastLoginAt: string | null;
  createdAt: string;
  /** Admin list only: records that keep this user from being deleted. */
  usage?: UsageDto;
}

/**
 * How many records still point at a branch, user, brand or model. It can be deleted only when
 * every count is 0; otherwise it is deactivated so the history keeps its names.
 */
export interface UsageDto {
  devices: number;
  users?: number;
  agentKeys?: number;
  events?: number;
}

export interface BranchDto {
  id: string;
  name: string;
  code: string;
  active: boolean;
  usage?: UsageDto;
}

export interface DeviceModelDto {
  id: string;
  brandId: string;
  name: string;
  type: DeviceType;
  aliases: string[];
  active: boolean;
  /** Only when an admin lists the catalog to manage it. */
  usage?: UsageDto;
}

export interface BrandDto {
  id: string;
  name: string;
  serialPattern: string | null;
  active: boolean;
  models: DeviceModelDto[];
  /** Only when an admin lists the catalog to manage it: devices of all its models. */
  usage?: UsageDto;
}

export interface DeviceEventDto {
  id: string;
  type: EventType;
  fromStatus: DeviceStatus | null;
  toStatus: DeviceStatus | null;
  changes: Record<string, [unknown, unknown]> | null;
  notes: string | null;
  actorLabel: string | null;
  actor: { id: string; name: string; username: string } | null;
  /** Where the change came from (web form, scanner, AI or agent). */
  source: CaptureSource;
  /** Names for the ids in changes.modelId / changes.branchId, so the timeline can show them. */
  names?: Record<string, string>;
  createdAt: string;
}

export interface DeviceDto {
  id: string;
  serial: string;
  mac: string | null;
  gponSn: string | null;
  firmware: string | null;
  identity: string | null;
  extraIds: Record<string, string> | null;
  status: DeviceStatus;
  notes: string | null;
  hasPhoto: boolean;
  source: CaptureSource;
  model: { id: string; name: string; type: DeviceType; brand: { id: string; name: string } };
  branch: { id: string; name: string; code: string };
  createdBy: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceDetailDto extends DeviceDto {
  events: DeviceEventDto[];
  /** Other devices that share this MAC or GPON SN (possible misread label). */
  warnings: string[];
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AuthResponse {
  accessToken: string;
  user: UserDto;
}

export interface ApiError {
  statusCode: number;
  message: string;
  code?: string;
  details?: unknown;
  /** Present on 409 DEVICE_EXISTS: the device that already has that serial. */
  deviceId?: string;
  device?: DeviceDto;
}

export interface AgentKeyDto {
  id: string;
  name: string;
  /** Visible start of the key, e.g. "nsk_Ab12Cd". */
  prefix: string;
  branch: { id: string; name: string; code: string } | null;
  createdBy: { id: string; name: string } | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

/** Only returned once, right after creating the key. */
export interface CreatedAgentKeyDto extends AgentKeyDto {
  key: string;
}

export interface AgentReportResponse {
  action: 'created' | 'updated';
  /** The model was not in the catalog and was added automatically under MikroTik. */
  modelCreated: boolean;
  device: DeviceDto;
}

// ---------- Dashboard ----------

export interface StatsCount {
  /** Enum value or record id; null for "no value". */
  key: string | null;
  label: string;
  count: number;
}

export interface BrandRecovery {
  brandId: string;
  brand: string;
  total: number;
  recovered: number;
  /** 0-1; recovered / total. */
  rate: number;
}

export interface StatsResponse {
  totals: {
    total: number;
    recovered: number;
    damaged: number;
    needsNetinstall: number;
    /** Registered since the 1st of the current month (local time), within the branch filter. */
    thisMonth: number;
  };
  byStatus: StatsCount[];
  byBrand: StatsCount[];
  /** Top 10 models; label is "Brand Model". */
  byModel: StatsCount[];
  byBranch: StatsCount[];
  /** One entry per day or week in the range (zero-filled); date is YYYY-MM-DD of the bucket start. */
  timeline: Array<{ date: string; count: number }>;
  recoveryByBrand: BrandRecovery[];
  bucket: 'day' | 'week';
  /** Time zone the day/week buckets and "this month" are computed in. */
  timeZone: string;
}

// ---------- Excel import (Admin → Importar) ----------

/** NEW = will be created; EXISTS = serial already registered (left as is); ERROR = cannot be imported; SKIPPED = no serial. */
export type ImportRowResult = 'NEW' | 'EXISTS' | 'ERROR' | 'SKIPPED';

export interface ImportRowDto {
  sheet: string;
  /** Row number as Excel shows it. */
  row: number;
  serial: string | null;
  mac: string | null;
  /** "Brand Model" from the catalog, or the text read when it did not match. */
  model: string | null;
  branch: string | null;
  status: DeviceStatus | null;
  /** ISO date of the record; null = the moment of the import. */
  date: string | null;
  notes: string | null;
  result: ImportRowResult;
  /** Why the row is skipped or rejected, in Spanish. */
  message: string | null;
}

export interface ImportSheetDto {
  name: string;
  /** Excel row with the column titles; null when none was found (the sheet is ignored). */
  headerRow: number | null;
  /** Recognized columns, e.g. { serial: "Numero Serie" }. */
  columns: Record<string, string>;
  rows: number;
  message: string | null;
}

export interface ImportPreviewDto {
  sheets: ImportSheetDto[];
  rows: ImportRowDto[];
  summary: Record<ImportRowResult, number>;
  /** Catalog models the import creates ("Crear los modelos que falten"), as "Brand Model". */
  newModels: string[];
}

export interface ImportResultDto extends ImportPreviewDto {
  /** Devices actually created (rows that were NEW in the preview and still free when saving). */
  created: number;
}
