import {
  CAPTURE_SOURCES,
  DEVICE_STATUSES,
  normalizeMac,
  normalizeSerial,
  SOURCE_LABELS,
  STATUS_LABELS,
  type CaptureSource,
  type DeviceStatus,
} from '@netstock/shared';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  PackageSearch,
  Plus,
  ScanBarcode,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  Select,
  SourceBadge,
  Spinner,
  StatusBadge,
} from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDate } from '../../lib/format';
import { exportDevices, lookupDevice, useBranches, useBrands, useDevices } from '../../lib/queries';
import { BarcodeScanner } from '../scan/BarcodeScanner';

export function DevicesListPage() {
  const [params, setParams] = useSearchParams();
  const filters = {
    q: params.get('q') ?? '',
    status: (params.get('status') ?? '') as DeviceStatus | '',
    source: (params.get('source') ?? '') as CaptureSource | '',
    brandId: params.get('brandId') ?? '',
    branchId: params.get('branchId') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    page: Number(params.get('page') ?? 1),
  };
  const navigate = useNavigate();
  const { readOnly } = useAuth();
  const [search, setSearch] = useState(filters.q);
  const [scanning, setScanning] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [exporting, setExporting] = useState(false);
  const { data: brands } = useBrands();
  const { data: branches } = useBranches();
  const { data, isLoading, isFetching } = useDevices(filters);

  const setFilter = (key: string, value: string) => {
    // Functional update: a debounced call must not overwrite filters changed in the meantime.
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (value) next.set(key, value);
        else next.delete(key);
        if (key !== 'page') next.delete('page');
        return next;
      },
      { replace: true },
    );
  };

  // Debounced search so we do not hit the API on every keystroke.
  const searchTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(searchTimer.current), []);
  const onSearchChange = (value: string) => {
    setSearch(value);
    window.clearTimeout(searchTimer.current);
    searchTimer.current = window.setTimeout(() => setFilter('q', value.trim()), 300);
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  /** A scanned serial opens its record; anything else (a MAC, a GPON SN) becomes the search text. */
  const onScan = async (code: string) => {
    setLookingUp(true);
    try {
      const serial = normalizeSerial(code);
      if (serial.length >= 3) {
        try {
          const device = await lookupDevice(serial);
          navigate(`/devices/${device.id}`);
          return;
        } catch (err) {
          if (!(err instanceof ApiError && err.status === 404)) throw err;
        }
      }
      const text = normalizeMac(code) ?? code.trim();
      window.clearTimeout(searchTimer.current);
      setSearch(text);
      setFilter('q', text);
      setScanning(false);
      toast.info(`Buscando "${text}"`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo buscar el código');
    } finally {
      setLookingUp(false);
    }
  };

  const onExport = async () => {
    setExporting(true);
    try {
      const count = await exportDevices(filters);
      toast.success(`Excel descargado (${count} equipos)`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'No se pudo exportar');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Equipos"
        subtitle={data ? `${data.total} ${data.total === 1 ? 'registrado' : 'registrados'}` : undefined}
        action={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="min-h-9 px-3 py-2 text-sm"
              onClick={() => void onExport()}
              loading={exporting}
              disabled={!data?.total}
              title="Descargar en Excel los equipos con los filtros actuales"
            >
              {!exporting && <FileSpreadsheet className="size-4" aria-hidden />} Exportar
            </Button>
            {!readOnly && (
              <Link
                to="/devices/new"
                className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-brand-400"
              >
                <Plus className="size-4" aria-hidden /> Nuevo
              </Link>
            )}
          </div>
        }
      />

      <div className="mb-4 space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-500"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Buscar"
              placeholder="Buscar por serial, MAC, GPON SN, identity o notas"
              className="pl-9"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
          <Button
            variant={scanning ? 'primary' : 'secondary'}
            className="px-3"
            onClick={() => setScanning((s) => !s)}
            aria-label={scanning ? 'Cerrar escáner' : 'Buscar escaneando un código'}
            title={scanning ? 'Cerrar escáner' : 'Buscar escaneando un código'}
          >
            {scanning ? <X className="size-5" aria-hidden /> : <ScanBarcode className="size-5" aria-hidden />}
          </Button>
        </div>
        {scanning && (
          <div className="space-y-2">
            <BarcodeScanner onCode={(code) => void onScan(code)} paused={lookingUp} />
            <p className="text-center text-xs text-slate-400">
              {lookingUp ? 'Buscando…' : 'Apunta al serial o a la MAC: si el serial existe se abre su ficha.'}
            </p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Estado
            <Select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Todos</option>
              {DEVICE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Marca
            <Select value={filters.brandId} onChange={(e) => setFilter('brandId', e.target.value)}>
              <option value="">Todas</option>
              {brands?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Origen
            <Select value={filters.source} onChange={(e) => setFilter('source', e.target.value)}>
              <option value="">Todos</option>
              {CAPTURE_SOURCES.map((s) => (
                <option key={s} value={s}>
                  {SOURCE_LABELS[s]}
                </option>
              ))}
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Sucursal
            <Select value={filters.branchId} onChange={(e) => setFilter('branchId', e.target.value)}>
              <option value="">Todas</option>
              {branches?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Desde
            <Input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => setFilter('from', e.target.value)}
            />
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Hasta
            <Input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => setFilter('to', e.target.value)}
            />
          </label>
        </div>
      </div>

      {isLoading ? (
        <Spinner />
      ) : !data?.items.length ? (
        <EmptyState icon={<PackageSearch className="size-8" />} title="Sin resultados">
          {filters.q ||
          filters.status ||
          filters.source ||
          filters.brandId ||
          filters.branchId ||
          filters.from ||
          filters.to
            ? 'Prueba con otros filtros.'
            : 'Aún no hay equipos registrados.'}
        </EmptyState>
      ) : (
        <ul
          className={`divide-y divide-slate-800 overflow-hidden rounded-2xl border border-slate-800 ${isFetching ? 'opacity-70' : ''}`}
        >
          {data.items.map((d) => (
            <li key={d.id}>
              <Link
                to={`/devices/${d.id}`}
                state={{ fromList: true }}
                className="flex items-center justify-between gap-3 bg-slate-900/60 px-4 py-3 hover:bg-slate-800/60"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm font-semibold">{d.serial}</p>
                  <p className="truncate text-xs text-slate-400">
                    {d.model.brand.name} {d.model.name} · {formatDate(d.createdAt)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={d.status} />
                  <SourceBadge source={d.source} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {data && totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between">
          <Button
            variant="secondary"
            disabled={filters.page <= 1}
            onClick={() => setFilter('page', String(filters.page - 1))}
          >
            <ChevronLeft className="size-4" aria-hidden /> Anterior
          </Button>
          <span className="text-sm text-slate-400">
            Página {filters.page} de {totalPages}
          </span>
          <Button
            variant="secondary"
            disabled={filters.page >= totalPages}
            onClick={() => setFilter('page', String(filters.page + 1))}
          >
            Siguiente <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </div>
  );
}
