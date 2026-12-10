import type { DeviceStatus } from '@netstock/shared';

/** Dot color per status (badges, pickers). */
export const statusDot: Record<DeviceStatus, string> = {
  RECOVERED: 'bg-emerald-400',
  DAMAGED: 'bg-red-400',
  NO_POWER: 'bg-orange-400',
  NEEDS_NETINSTALL: 'bg-amber-400',
  E_WASTE: 'bg-slate-400',
  IN_REVIEW: 'bg-violet-400',
};
