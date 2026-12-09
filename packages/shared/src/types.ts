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
  createdAt: string;
}

export interface BranchDto {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

export interface DeviceModelDto {
  id: string;
  brandId: string;
  name: string;
  type: DeviceType;
  aliases: string[];
  active: boolean;
}

export interface BrandDto {
  id: string;
  name: string;
  serialPattern: string | null;
  active: boolean;
  models: DeviceModelDto[];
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
  createdAt: string;
}

export interface DeviceDto {
  id: string;
  serial: string;
  mac: string | null;
  gponSn: string | null;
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
