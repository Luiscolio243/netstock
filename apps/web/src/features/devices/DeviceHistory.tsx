import { EVENT_LABELS, type DeviceEventDto, type DeviceStatus } from '@netstock/shared';
import { ArrowRight, CircleDot, Eye, Pencil, PlusCircle, RadioTower } from 'lucide-react';
import { STATUS_STYLES } from '../../components/status-colors';
import { SourceBadge, StatusBadge } from '../../components/ui';
import { cn, formatDateTime } from '../../lib/format';

const FIELD_LABELS: Record<string, string> = {
  serial: 'S/N',
  mac: 'MAC',
  gponSn: 'GPON SN',
  extraIds: 'Otros identificadores',
  modelId: 'Modelo',
  notes: 'Notas',
  branchId: 'Sucursal',
  firmware: 'RouterOS',
  identity: 'Identity',
  photo: 'Foto',
};

const ICONS = {
  CREATED: PlusCircle,
  STATUS_CHANGED: CircleDot,
  UPDATED: Pencil,
  RESCANNED: Eye,
} as const;

/** "agent:Banco LMM" → "Agente Banco LMM" */
const actorText = (label: string | null) =>
  label?.startsWith('agent:') ? `Agente ${label.slice('agent:'.length)}` : label;

function describeValue(value: unknown, names?: Record<string, string>): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string' && names?.[value]) return names[value];
  if (typeof value === 'object')
    return Object.entries(value)
      .map(([k, v]) => `${k}: ${String(v)}`)
      .join(', ');
  return String(value);
}

/** Dot color of an event: the status it left the device in, or neutral for data changes and re-checks. */
function eventTone(event: DeviceEventDto) {
  const status = event.toStatus as DeviceStatus | null | undefined;
  if ((event.type === 'STATUS_CHANGED' || event.type === 'CREATED') && status && STATUS_STYLES[status])
    return STATUS_STYLES[status];
  return null;
}

/** Timeline of everything that happened to a device: who, when and what changed. */
export function DeviceHistory({ events }: { events: DeviceEventDto[] }) {
  return (
    <ol className="relative ml-3 space-y-5 border-l border-border pl-6">
      {events.map((event) => {
        const Icon = event.source === 'AGENT' ? RadioTower : ICONS[event.type];
        const who = event.actor?.name ?? actorText(event.actorLabel) ?? 'Sistema';
        const changes = Object.entries(event.changes ?? {});
        const tone = eventTone(event);
        return (
          <li key={event.id} className="relative">
            <span
              className={cn(
                'absolute top-0 -left-[37px] flex size-6 items-center justify-center rounded-full border bg-surface',
                tone ? tone.border : 'border-border-field',
              )}
            >
              <Icon className={cn('size-3.5', tone ? tone.text : 'text-text-muted')} aria-hidden />
            </span>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-text">
              {EVENT_LABELS[event.type]}
              {event.type === 'STATUS_CHANGED' && event.fromStatus && event.toStatus && (
                <span className="inline-flex flex-wrap items-center gap-1.5 font-normal">
                  <StatusBadge status={event.fromStatus as DeviceStatus} size="sm" />
                  <ArrowRight className="size-3.5 text-text-subtle" aria-hidden />
                  <StatusBadge status={event.toStatus as DeviceStatus} size="sm" />
                </span>
              )}
              {event.type === 'CREATED' && event.toStatus && (
                <span className="inline-flex items-center gap-1.5 font-normal text-text-muted">
                  como <StatusBadge status={event.toStatus} size="sm" />
                </span>
              )}
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-text-subtle">
              <span>
                {formatDateTime(event.createdAt)} · {who}
              </span>
              <SourceBadge source={event.source} />
            </p>
            {changes.length > 0 && (
              <ul className="mt-1.5 space-y-0.5 text-xs text-text-muted">
                {changes.map(([field, [before, after]]) => (
                  <li key={field}>
                    {FIELD_LABELS[field] ?? field}:{' '}
                    <span className="line-through opacity-70">{describeValue(before, event.names)}</span> →{' '}
                    <span className="text-text">{describeValue(after, event.names)}</span>
                  </li>
                ))}
              </ul>
            )}
            {event.notes && (
              <p className="mt-2 rounded-md bg-surface-2 px-3 py-2 text-sm text-text">{event.notes}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
