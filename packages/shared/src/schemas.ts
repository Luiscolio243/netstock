import { z } from 'zod';
import { DEVICE_STATUSES, DEVICE_TYPES, ROLES, CAPTURE_SOURCES } from './enums.js';
import { normalizeMac, normalizeSerial } from './identifiers.js';

/**
 * Request schemas shared by the API (validation) and the web app (forms).
 * Error messages are in Spanish because they reach the user.
 */

const id = z.string().min(1);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres`)
    .transform((v) => (v === '' ? null : v))
    .nullish();

const serial = z
  .string()
  .trim()
  .min(3, 'El serial es muy corto')
  .max(64, 'El serial es muy largo')
  .transform(normalizeSerial);

const mac = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === '') return null;
    const normalized = normalizeMac(v);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'MAC inválida (ej. AA:BB:CC:DD:EE:FF)' });
      return z.NEVER;
    }
    return normalized;
  })
  .nullish();

const extraIds = z
  .record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(128))
  .refine((r) => Object.keys(r).length <= 10, 'Máximo 10 identificadores extra')
  .nullish();

// ---------- Auth ----------

export const loginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, 'Ingresa tu usuario'),
  password: z.string().min(1, 'Ingresa tu contraseña'),
});
export type LoginInput = z.infer<typeof loginSchema>;

// ---------- Users ----------

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Usuario: 3-32 caracteres (letras, números, . _ -)');
const password = z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(128);

export const createUserSchema = z.object({
  username,
  name: z.string().trim().min(2, 'Nombre muy corto').max(80),
  password,
  role: z.enum(ROLES),
  branchId: id.nullish(),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    password,
    role: z.enum(ROLES),
    branchId: id.nullable(),
    active: z.boolean(),
  })
  .partial();
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

// ---------- Branches ----------

export const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,10}$/, 'Código: 2-10 letras o números'),
});
export const updateBranchSchema = createBranchSchema.extend({ active: z.boolean() }).partial();
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

// ---------- Catalog ----------

export const createBrandSchema = z.object({
  name: z.string().trim().min(2).max(60),
  serialPattern: z
    .string()
    .trim()
    .max(200)
    .refine((p) => {
      try {
        new RegExp(p);
        return true;
      } catch {
        return false;
      }
    }, 'Expresión regular inválida')
    .transform((v) => (v === '' ? null : v))
    .nullish(),
});
export const updateBrandSchema = createBrandSchema.extend({ active: z.boolean() }).partial();
export type CreateBrandInput = z.infer<typeof createBrandSchema>;
export type UpdateBrandInput = z.infer<typeof updateBrandSchema>;

export const createModelSchema = z.object({
  brandId: id,
  name: z.string().trim().min(1).max(60),
  type: z.enum(DEVICE_TYPES),
  aliases: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
});
export const updateModelSchema = createModelSchema
  .omit({ brandId: true })
  .extend({ active: z.boolean() })
  .partial();
export type CreateModelInput = z.infer<typeof createModelSchema>;
export type UpdateModelInput = z.infer<typeof updateModelSchema>;

// ---------- Devices ----------

export const createDeviceSchema = z.object({
  serial,
  mac,
  gponSn: z
    .string()
    .trim()
    .max(64)
    .transform((v) => (v === '' ? null : normalizeSerial(v)))
    .nullish(),
  extraIds,
  modelId: id,
  status: z.enum(DEVICE_STATUSES),
  notes: optionalText(1000),
  firmware: optionalText(64),
  identity: optionalText(128),
  source: z.enum(CAPTURE_SOURCES).default('MANUAL'),
  /** Optional: empty means the API falls back to the user's branch. */
  branchId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullish(),
});
export type CreateDeviceInput = z.input<typeof createDeviceSchema>;
export type CreateDeviceData = z.output<typeof createDeviceSchema>;

export const updateDeviceSchema = createDeviceSchema
  .omit({ source: true })
  .partial()
  .extend({
    eventNote: optionalText(500),
    /** Where the change was made; recorded in the history. Only the agent can report AGENT. */
    source: z.enum(['BARCODE', 'MANUAL', 'AI_VISION']).optional(),
  });
export type UpdateDeviceInput = z.input<typeof updateDeviceSchema>;
export type UpdateDeviceData = z.output<typeof updateDeviceSchema>;

export const deviceFiltersSchema = z.object({
  q: z.string().trim().max(64).optional(),
  status: z.enum(DEVICE_STATUSES).optional(),
  source: z.enum(CAPTURE_SOURCES).optional(),
  brandId: id.optional(),
  modelId: id.optional(),
  branchId: id.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
/** Filters of the device list, also used by the Excel export. */
export type DeviceFiltersQuery = z.output<typeof deviceFiltersSchema>;

export const listDevicesQuerySchema = deviceFiltersSchema.extend({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type ListDevicesQuery = z.output<typeof listDevicesQuerySchema>;

// ---------- Excel import ----------

/** Multipart fields sent with the .xlsx file (Admin → Importar). */
export const importDevicesSchema = z.object({
  /** Branch for rows that do not say one; empty = the admin's branch. */
  branchId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullish(),
  /** Brand where models missing from the catalog are created; empty = do not create (those rows fail). */
  createModelsBrandId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullish(),
});
export type ImportDevicesInput = z.output<typeof importDevicesSchema>;

// ---------- Dashboard ----------

export const statsQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  branchId: id.optional(),
  /** Bucket size of the registrations-over-time chart. */
  bucket: z.enum(['day', 'week']).default('day'),
});
export type StatsQuery = z.output<typeof statsQuerySchema>;

export const lookupDeviceQuerySchema = z.object({ serial });

// ---------- MikroTik agent ----------

export const createAgentKeySchema = z.object({
  name: z.string().trim().min(2, 'Nombre muy corto').max(60),
  /** Optional: restricts the key to one branch. */
  branchId: z
    .string()
    .transform((v) => (v === '' ? null : v))
    .nullish(),
});
export type CreateAgentKeyInput = z.input<typeof createAgentKeySchema>;
export type CreateAgentKeyData = z.output<typeof createAgentKeySchema>;

/** What the agent reports for each device it sees (POST /api/agent/devices). */
export const agentDeviceReportSchema = z.object({
  /** Empty when the device could not be read (it is then identified by its MAC). */
  serial: z
    .string()
    .trim()
    .max(64)
    .transform((v) => (v === '' ? null : normalizeSerial(v)))
    .refine((v) => v === null || v.length >= 3, 'El serial es muy corto')
    .nullish(),
  /** MAC from MNDP: always present, it is how the agent sees the device. */
  mac: z
    .string()
    .trim()
    .transform((v, ctx) => {
      const normalized = normalizeMac(v);
      if (!normalized) {
        ctx.addIssue({ code: 'custom', message: 'MAC inválida' });
        return z.NEVER;
      }
      return normalized;
    }),
  /** RouterOS model or MNDP board name, e.g. "RBLHG-5nD". Matched against catalog names and aliases. */
  model: z.string().trim().min(1, 'Falta el modelo').max(60),
  firmware: optionalText(64),
  identity: optionalText(128),
  /** Branch code, e.g. "LMM". Defaults to the key's branch. */
  branch: z.string().trim().toUpperCase().max(10).optional(),
  status: z.enum(DEVICE_STATUSES),
  /** When the agent saw the device; differs from now for reports sent later from the offline queue. */
  detectedAt: z.coerce
    .date()
    .refine((d) => d.getTime() <= Date.now() + 5 * 60_000, 'La fecha está en el futuro')
    .optional(),
  notes: optionalText(500),
});
export type AgentDeviceReportInput = z.input<typeof agentDeviceReportSchema>;
export type AgentDeviceReport = z.output<typeof agentDeviceReportSchema>;
