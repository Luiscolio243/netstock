import { EVENT_LABELS, STATUS_LABELS, type DeviceEventDto, type DeviceStatus } from '@netstock/shared';
import { ArrowRight, CircleDot, Eye, Pencil, PlusCircle } from 'lucide-react';
import { formatDateTime } from '../../lib/format';

const FIELD_LABELS: Record<string, string> = {
  serial: 'S/N',
  mac: 'MAC',
  gponSn: 'GPON SN',
  extraIds: 'Otros identificadores',
  modelId: 'Modelo',
  notes: 'Notas',
  branchId: 'Sucursal',
  photo: 'Foto',
};

const ICONS = {
  CREATED: PlusCircle,
  STATUS_CHANGED: CircleDot,
  UPDATED: Pencil,
  RESCANNED: Eye,
} as const;

function describeValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(', ');
  return String(value);
}

/** Timeline of everything that happened to a device: who, when and what changed. */
export function DeviceHistory({ events }: { events: DeviceEventDto[] }) {
  return (
    <ol className="relative space-y-4 border-l border-slate-800 pl-5">
      {events.map((event) => {
        const Icon = ICONS[event.type];
        const who = event.actor?.name ?? event.actorLabel ?? 'Sistema';
        const changes = Object.entries(event.changes ?? {}).filter(
          ([field]) => field !== 'modelId' && field !== 'branchId',
        );
        const otherFields = Object.keys(event.changes ?? {}).filter(
          (f) => f === 'modelId' || f === 'branchId',
        );
        return (
          <li key={event.id} className="relative">
            <span className="absolute -left-[29px] flex size-6 items-center justify-center rounded-full border border-slate-700 bg-slate-900">
              <Icon className="size-3.5 text-brand-400" aria-hidden />
            </span>
            <p className="text-sm font-semibold text-slate-100">
              {EVENT_LABELS[event.type]}
              {event.type === 'STATUS_CHANGED' && event.fromStatus && event.toStatus && (
                <span className="ml-1 font-normal text-slate-300">
                  {STATUS_LABELS[event.fromStatus as DeviceStatus]} <ArrowRight className="inline size-3" />{' '}
                  {STATUS_LABELS[event.toStatus as DeviceStatus]}
                </span>
              )}
              {event.type === 'CREATED' && event.toStatus && (
                <span className="ml-1 font-normal text-slate-300">como {STATUS_LABELS[event.toStatus]}</span>
              )}
            </p>
            <p className="text-xs text-slate-500">
              {formatDateTime(event.createdAt)} · {who}
            </p>
            {changes.length > 0 && (
              <ul className="mt-1 space-y-0.5 text-xs text-slate-400">
                {changes.map(([field, [before, after]]) => (
                  <li key={field}>
                    {FIELD_LABELS[field] ?? field}:{' '}
                    <span className="line-through opacity-70">{describeValue(before)}</span> →{' '}
                    <span className="text-slate-200">{describeValue(after)}</span>
                  </li>
                ))}
              </ul>
            )}
            {otherFields.length > 0 && (
              <p className="mt-1 text-xs text-slate-400">
                Cambió: {otherFields.map((f) => FIELD_LABELS[f]).join(', ')}
              </p>
            )}
            {event.notes && (
              <p className="mt-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-sm text-slate-300">
                {event.notes}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
