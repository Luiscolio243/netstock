/**
 * Domain enums shared by the API and the web app.
 * Values mirror the Prisma enums in apps/api/prisma/schema.prisma.
 */

export const Role = {
  ADMIN: 'ADMIN',
  TECHNICIAN: 'TECHNICIAN',
  /** Read-only (public demo): can see everything an admin sees, cannot change anything. */
  VIEWER: 'VIEWER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];
export const ROLES = Object.values(Role) as [Role, ...Role[]];

export const DeviceType = {
  ONU: 'ONU',
  ROUTER: 'ROUTER',
  OTHER: 'OTHER',
} as const;
export type DeviceType = (typeof DeviceType)[keyof typeof DeviceType];
export const DEVICE_TYPES = Object.values(DeviceType) as [DeviceType, ...DeviceType[]];

export const DeviceStatus = {
  RECOVERED: 'RECOVERED',
  DAMAGED: 'DAMAGED',
  NO_POWER: 'NO_POWER',
  NEEDS_NETINSTALL: 'NEEDS_NETINSTALL',
  E_WASTE: 'E_WASTE',
  /** Waiting for a technician to decide ("En evaluación", imported rows without a status). */
  IN_REVIEW: 'IN_REVIEW',
} as const;
export type DeviceStatus = (typeof DeviceStatus)[keyof typeof DeviceStatus];
export const DEVICE_STATUSES = Object.values(DeviceStatus) as [DeviceStatus, ...DeviceStatus[]];

export const CaptureSource = {
  BARCODE: 'BARCODE',
  MANUAL: 'MANUAL',
  AI_VISION: 'AI_VISION',
  AGENT: 'AGENT',
  /** Loaded from an Excel file (Admin → Importar). */
  IMPORT: 'IMPORT',
} as const;
export type CaptureSource = (typeof CaptureSource)[keyof typeof CaptureSource];
export const CAPTURE_SOURCES = Object.values(CaptureSource) as [CaptureSource, ...CaptureSource[]];

export const EventType = {
  CREATED: 'CREATED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  UPDATED: 'UPDATED',
  RESCANNED: 'RESCANNED',
} as const;
export type EventType = (typeof EventType)[keyof typeof EventType];
