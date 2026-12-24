import { DEVICE_STATUSES, STATUS_LABELS, type DeviceStatus } from '@netstock/shared';
import { Check } from 'lucide-react';
import { cn } from '../lib/format';
import { STATUS_STYLES } from './status-colors';

/** Large tap targets instead of a <select>: picking a status is the most frequent action in the workshop. */
export function StatusPicker({
  value,
  onChange,
  name = 'status',
}: {
  value: DeviceStatus | undefined;
  onChange: (status: DeviceStatus) => void;
  name?: string;
}) {
  return (
    <div role="radiogroup" className="grid grid-cols-2 gap-2">
      {DEVICE_STATUSES.map((status) => {
        const selected = value === status;
        const style = STATUS_STYLES[status];
        const Icon = style.icon;
        return (
          <label
            key={status}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
              'has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand',
              selected
                ? cn(style.border, style.tint, 'text-text')
                : 'border-border bg-surface-2 text-text-muted hover:border-border-field hover:bg-surface-3 hover:text-text',
            )}
          >
            <input
              type="radio"
              name={name}
              value={status}
              checked={selected}
              onChange={() => onChange(status)}
              className="sr-only"
            />
            <Icon className={cn('size-4 shrink-0', style.text)} aria-hidden />
            <span className="min-w-0 flex-1">{STATUS_LABELS[status]}</span>
            {selected && <Check className={cn('size-4 shrink-0', style.text)} aria-hidden />}
          </label>
        );
      })}
    </div>
  );
}
