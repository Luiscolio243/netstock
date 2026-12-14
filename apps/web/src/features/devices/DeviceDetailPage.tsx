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
    <div className="flex justify-between gap-4 py-2 text-sm">
      <dt className="text-slate-400">{label}</dt>
      <dd className="text-right text-slate-100">{children}</dd>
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
      <EmptyState title="Equipo no encontrado">{error instanceof ApiError ? error.message : null}</EmptyState>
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

  return (
    <div className="space-y-4">
      {fromScan && (
        <div className="flex items-start gap-2 rounded-xl border border-brand-500/30 bg-brand-500/10 p-3 text-sm text-brand-50">
          <ScanLine className="mt-0.5 size-4 shrink-0 text-brand-300" aria-hidden />
          Este serial ya estaba registrado. Revisa su historial y actualiza el estado si cambió.
        </div>
      )}

      <BackToList />

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-400">
            {device.model.brand.name} · {device.model.name}
          </p>
          <h1 className="truncate font-mono text-xl font-bold">{device.serial}</h1>
          <div className="mt-1">
            <StatusBadge status={device.status} />
          </div>
        </div>
        {!readOnly && (
          <Link
            to={`/devices/${device.id}/edit`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-3 py-2 text-sm font-medium hover:bg-slate-800"
          >
            <Pencil className="size-4" aria-hidden /> Editar
          </Link>
        )}
      </div>

      {isPlaceholderSerial(device.serial) && (
        <div className="flex items-start gap-2 rounded-xl border border-violet-400/30 bg-violet-500/10 p-3 text-sm text-violet-100">
          <RadioTower className="mt-0.5 size-4 shrink-0 text-violet-300" aria-hidden />
          Serial provisional: el agente detectó este equipo por MAC pero no pudo leerlo. Cuando lo vuelva a
          leer (por ejemplo después del Netinstall) se reemplaza por el serial real.
        </div>
      )}

      {device.warnings.length > 0 && (
        <div
          className="space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200"
          role="alert"
        >
          {device.warnings.map((w) => (
            <p key={w} className="flex gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
            </p>
          ))}
        </div>
      )}

      <Card>
        <dl className="divide-y divide-slate-800">
          <Row label="MAC">{device.mac ? <span className="font-mono">{device.mac}</span> : '—'}</Row>
          <Row label="GPON SN">
            {device.gponSn ? <span className="font-mono">{device.gponSn}</span> : '—'}
          </Row>
          {device.identity && <Row label="Identity">{device.identity}</Row>}
          {device.firmware && (
            <Row label="RouterOS">
              <span className="font-mono">{device.firmware}</span>
            </Row>
          )}
          {Object.entries(device.extraIds ?? {}).map(([k, v]) => (
            <Row key={k} label={k}>
              <span className="font-mono">{v}</span>
            </Row>
          ))}
          <Row label="Sucursal">{device.branch.name}</Row>
          <Row label="Registrado">
            {formatDateTime(device.createdAt)}
            {device.createdBy && (
              <span className="block text-xs text-slate-400">por {device.createdBy.name}</span>
            )}
          </Row>
          <Row label="Origen">
            <SourceBadge source={device.source} />
          </Row>
        </dl>
        {device.notes && (
          <p className="mt-2 rounded-lg bg-slate-950 p-3 text-sm text-slate-300">{device.notes}</p>
        )}
      </Card>

      {!readOnly && (
        <Card className="space-y-3">
          <h2 className="font-semibold">Actualizar estado</h2>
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

      <Card>
        <DevicePhoto
          deviceId={device.id}
          hasPhoto={device.hasPhoto}
          version={device.updatedAt}
          readOnly={readOnly}
        />
      </Card>

      <Card>
        <h2 className="mb-3 flex items-center gap-2 font-semibold">
          <History className="size-4 text-brand-400" aria-hidden /> Historial
        </h2>
        <DeviceHistory events={device.events} />
      </Card>

      {isAdmin && (
        <Button variant="ghost" block className="text-red-300" loading={remove.isPending} onClick={onDelete}>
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
      className="-ml-1 inline-flex min-h-11 items-center gap-1 rounded-lg px-1 text-sm font-medium text-slate-300 hover:text-white"
    >
      <ChevronLeft className="size-4" aria-hidden /> Equipos
    </button>
  );
}
