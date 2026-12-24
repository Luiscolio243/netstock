import type { DeviceStatus } from '@netstock/shared';
import {
  CheckCircle2,
  HardDriveDownload,
  Hourglass,
  PowerOff,
  Recycle,
  XCircle,
  type LucideIcon,
} from 'lucide-react';

export interface StatusStyle {
  /** Same value as the --color-status-* token in index.css; used where a class cannot be (chart SVG fills). */
  hex: string;
  icon: LucideIcon;
  /** Badge: 14 % tint of the status color with text in the same tone. */
  badge: string;
  /** Just the 14 % tint (selected status picker option). */
  tint: string;
  /** Text and icon color. */
  text: string;
  /** Solid fill (row stripe, timeline dot). */
  solid: string;
  /** Selected border (status picker). */
  border: string;
}

/** The one place that says how each device status looks: badges, rows, picker, history and charts. */
export const STATUS_STYLES: Record<DeviceStatus, StatusStyle> = {
  RECOVERED: {
    hex: '#3dd68c',
    icon: CheckCircle2,
    badge: 'bg-status-recovered/14 text-status-recovered',
    tint: 'bg-status-recovered/14',
    text: 'text-status-recovered',
    solid: 'bg-status-recovered',
    border: 'border-status-recovered',
  },
  DAMAGED: {
    hex: '#ff6b6b',
    icon: XCircle,
    badge: 'bg-status-damaged/14 text-status-damaged',
    tint: 'bg-status-damaged/14',
    text: 'text-status-damaged',
    solid: 'bg-status-damaged',
    border: 'border-status-damaged',
  },
  NO_POWER: {
    hex: '#ff9f43',
    icon: PowerOff,
    badge: 'bg-status-no-power/14 text-status-no-power',
    tint: 'bg-status-no-power/14',
    text: 'text-status-no-power',
    solid: 'bg-status-no-power',
    border: 'border-status-no-power',
  },
  NEEDS_NETINSTALL: {
    hex: '#f5c542',
    icon: HardDriveDownload,
    badge: 'bg-status-netinstall/14 text-status-netinstall',
    tint: 'bg-status-netinstall/14',
    text: 'text-status-netinstall',
    solid: 'bg-status-netinstall',
    border: 'border-status-netinstall',
  },
  E_WASTE: {
    hex: '#a3adb8',
    icon: Recycle,
    badge: 'bg-status-ewaste/14 text-status-ewaste',
    tint: 'bg-status-ewaste/14',
    text: 'text-status-ewaste',
    solid: 'bg-status-ewaste',
    border: 'border-status-ewaste',
  },
  IN_REVIEW: {
    hex: '#b69cff',
    icon: Hourglass,
    badge: 'bg-status-review/14 text-status-review',
    tint: 'bg-status-review/14',
    text: 'text-status-review',
    solid: 'bg-status-review',
    border: 'border-status-review',
  },
};
