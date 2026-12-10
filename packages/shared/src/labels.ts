import type { CaptureSource, DeviceStatus, DeviceType, EventType, Role } from './enums.js';

/** Spanish UI labels. Code stays in English; everything the user reads is Spanish. */

export const STATUS_LABELS: Record<DeviceStatus, string> = {
  RECOVERED: 'Recuperado',
  DAMAGED: 'Dañado',
  NO_POWER: 'No enciende',
  NEEDS_NETINSTALL: 'Requiere Netinstall',
  E_WASTE: 'Reciclaje electrónico',
  IN_REVIEW: 'En revisión',
};

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrador',
  TECHNICIAN: 'Técnico',
  VIEWER: 'Solo lectura (demo)',
};

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  ONU: 'ONU',
  ROUTER: 'Router / Antena',
  OTHER: 'Otro',
};

export const SOURCE_LABELS: Record<CaptureSource, string> = {
  BARCODE: 'Código de barras',
  MANUAL: 'Captura manual',
  AI_VISION: 'Foto (IA)',
  AGENT: 'Agente MikroTik',
  IMPORT: 'Excel',
};

export const EVENT_LABELS: Record<EventType, string> = {
  CREATED: 'Registrado',
  STATUS_CHANGED: 'Cambio de estado',
  UPDATED: 'Datos actualizados',
  RESCANNED: 'Revisado de nuevo',
};
