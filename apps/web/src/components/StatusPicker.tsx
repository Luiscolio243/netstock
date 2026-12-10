import { DEVICE_STATUSES, STATUS_LABELS, type DeviceStatus } from '@netstock/shared';
import { cn } from '../lib/format';
import { statusDot } from './status-colors';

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
        return (
          <label
            key={status}
            className={cn(
              'flex min-h-12 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium transition',
              selected
                ? 'border-brand-400 bg-brand-500/10 text-slate-50'
                : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-600',
              status === 'E_WASTE' && 'col-span-2',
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
            <span className={cn('size-2.5 shrink-0 rounded-full', statusDot[status])} aria-hidden />
            {STATUS_LABELS[status]}
          </label>
        );
      })}
    </div>
  );
}
