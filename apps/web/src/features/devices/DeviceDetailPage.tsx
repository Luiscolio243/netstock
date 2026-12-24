import { isPlaceholderSerial, type DeviceStatus } from '@netstock/shared';
import {
  AlertTriangle,
  CheckCheck,
  ChevronLeft,
  History,
  Pencil,
  RadioTower,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { buttonClass } from '../../components/button-styles';
import { StatusPicker } from '../../components/StatusPicker';
import {
  Button,
  Card,
  EmptyState,
  Field,
  SourceBadge,
  Spinner,
  StatusBadge,
  Textarea,
} from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime } from '../../lib/format';
import { useDevice, useDeviceMutations } from '../../lib/queries';
import { DeviceHistory } from './DeviceHistory';
import { DevicePhoto } from './DevicePhoto';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-2.5 text-sm">
      <dt className="shrink-0 text-text-muted">{label}</dt>
      <dd className="min-w-0 text-right break-words text-text">{children}</dd>
    </div>
  );
}

export function DeviceDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const navState = useLocation().state as {
    fromScan?: boolean;
    source?: 'BARCODE' | 'MANUAL' | 'AI_VISION';
  } | null;
  const fromScan = navState?.fromScan;
  const { isAdmin, readOnly } = useAuth();
  const { data: device, isLoading, error } = useDevice(id);
  const { update, remove } = useDeviceMutations();
  const [status, setStatus] = useState<DeviceStatus | undefined>();
  const [note, setNote] = useState('');

  if (isLoading) return <Spinner />;
  if (error || !device) {
    return (
      <EmptyState tone="error" title="Equipo no encontrado">
        {error instanceof ApiError ? error.message : null}
      </EmptyState>
    );
  }

  const save = async (nextStatus?: DeviceStatus) => {
    try {
      await update.mutateAsync({
        id: device.id,
        status: nextStatus,
        eventNote: note || null,
        // Opened from the scanner (or the AI reader): the history records how the device was checked.
        source: navState?.source ?? 'MANUAL',
      });
      toast.success(
        nextStatus && nextStatus !== device.status ? 'Estado actualizado' : 'Revisión registrada',
      );
      setNote('');
      setStatus(undefined);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo guardar');
    }
  };

  const onDelete = async () => {
    if (
      !window.confirm(
        `¿Eliminar el equipo ${device.serial} y todo su historial? Esta acción no se puede deshacer.`,
      )
    )
      return;
    await remove.mutateAsync(device.id);
    toast.success('Equipo eliminado');
    navigate('/devices', { replace: true });
  };

  // On phones "Actualizar estado" comes right after the header (the most frequent action) and the
  // data after it; from sm up the source order is kept. Visual order only.
  return (
    <div className="flex flex-col gap-4">
      {fromScan && (
        <div className="flex items-start gap-2 rounded-md border border-brand/30 bg-brand-soft p-3 text-sm text-text">
          <ScanLine className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          Este serial ya estaba registrado. Revisa su historial y actualiza el estado si cambió.
        </div>
      )}

      <BackToList />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <p className="text-sm text-text-muted">
            {device.model.brand.name} · {device.model.name}
          </p>
          <h1 className="serial text-xl font-semibold break-all text-text sm:text-2xl">{device.serial}</h1>
          <StatusBadge status={device.status} size="lg" />
        </div>
        {!readOnly && (
          <Link
            to={`/devices/${device.id}/edit`}
            className={buttonClass({ variant: 'secondary', className: 'shrink-0 text-sm' })}
          >
            <Pencil className="size-4" aria-hidden /> Editar
          </Link>
        )}
      </div>

      {isPlaceholderSerial(device.serial) && (
        <div className="flex items-start gap-2 rounded-md border border-border bg-surface-2 p-3 text-sm text-text-muted">
          <RadioTower className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden />
          Serial provisional: el agente detectó este equipo por MAC pero no pudo leerlo. Cuando lo vuelva a
          leer (por ejemplo después del Netinstall) se reemplaza por el serial real.
        </div>
      )}

      {device.warnings.length > 0 && (
        <div
          className="space-y-1 rounded-md border border-warn/40 bg-warn/10 p-3 text-sm text-warn"
          role="alert"
        >
          {device.warnings.map((w) => (
            <p key={w} className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
            </p>
          ))}
        </div>
      )}

      <Card className="max-sm:order-2">
        <dl className="divide-y divide-border">
          <Row label="MAC">{device.mac ? <span className="serial">{device.mac}</span> : '—'}</Row>
          <Row label="GPON SN">{device.gponSn ? <span className="serial">{device.gponSn}</span> : '—'}</Row>
          {device.identity && <Row label="Identity">{device.identity}</Row>}
          {device.firmware && (
            <Row label="RouterOS">
              <span className="serial">{device.firmware}</span>
            </Row>
          )}
          {Object.entries(device.extraIds ?? {}).map(([k, v]) => (
            <Row key={k} label={k}>
              <span className="serial">{v}</span>
            </Row>
          ))}
          <Row label="Sucursal">{device.branch.name}</Row>
          <Row label="Registrado">
            {formatDateTime(device.createdAt)}
            {device.createdBy && (
              <span className="block text-xs text-text-subtle">por {device.createdBy.name}</span>
            )}
          </Row>
          <Row label="Origen">
            <SourceBadge source={device.source} />
          </Row>
        </dl>
        {device.notes && (
          <p className="mt-3 rounded-md bg-surface-2 p-3 text-sm whitespace-pre-line text-text">
            {device.notes}
          </p>
        )}
      </Card>

      {!readOnly && (
        <Card className="space-y-4 max-sm:order-1">
          <h2 className="text-base font-semibold">Actualizar estado</h2>
          <StatusPicker value={status ?? device.status} onChange={setStatus} name="quick-status" />
          <Field label="Nota de la revisión (opcional)" htmlFor="event-note">
            <Textarea
              id="event-note"
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Se hizo Netinstall, quedó OK"
            />
          </Field>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" loading={update.isPending && !status} onClick={() => save()}>
              <CheckCheck className="size-4" aria-hidden /> Revisado
            </Button>
            <Button
              disabled={!status || status === device.status}
              loading={update.isPending && Boolean(status)}
              onClick={() => save(status)}
            >
              Guardar estado
            </Button>
          </div>
        </Card>
      )}

      <Card className="max-sm:order-3">
        <DevicePhoto
          deviceId={device.id}
          hasPhoto={device.hasPhoto}
          version={device.updatedAt}
          readOnly={readOnly}
        />
      </Card>

      <Card className="max-sm:order-4">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
          <History className="size-5 text-brand" aria-hidden /> Historial
        </h2>
        <DeviceHistory events={device.events} />
      </Card>

      {isAdmin && (
        <Button
          variant="danger-ghost"
          block
          className="max-sm:order-5"
          loading={remove.isPending}
          onClick={onDelete}
        >
          <Trash2 className="size-4" aria-hidden /> Eliminar equipo (captura errónea)
        </Button>
      )}
    </div>
  );
}

/**
 * Back to the list. Opened from the list, going back keeps its filters and page; opened from the
 * scanner, a link or after registering a device, it opens the list instead.
 */
function BackToList() {
  const navigate = useNavigate();
  const fromList = (useLocation().state as { fromList?: boolean } | null)?.fromList;
  return (
    <button
      type="button"
      onClick={() => (fromList ? navigate(-1) : navigate('/devices'))}
      className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm font-medium text-text-muted transition-colors hover:bg-surface-2 hover:text-text"
    >
      <ChevronLeft className="size-4" aria-hidden /> Equipos
    </button>
  );
}
