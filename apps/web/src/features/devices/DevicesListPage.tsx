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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  PackageSearch,
  Plus,
  ScanBarcode,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { buttonClass } from '../../components/button-styles';
import { STATUS_STYLES } from '../../components/status-colors';
import {
  Button,
  EmptyState,
  Input,
  PageHeader,
  ProgressBar,
  Select,
  SkeletonRows,
  SourceBadge,
  StatusBadge,
} from '../../components/ui';
import { ApiError } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { cn, formatDate } from '../../lib/format';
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
  // Filters start open from the sm breakpoint (640 px) up; on phones they start folded.
  const [filtersOpenAtStart] = useState(() => window.matchMedia('(min-width: 40rem)').matches);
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

  // Presentation only: how many of the six filters have a value, for the "Filtros" summary.
  const activeFilters = [
    filters.status,
    filters.brandId,
    filters.source,
    filters.branchId,
    filters.from,
    filters.to,
  ].filter(Boolean).length;
  const filterLabel = 'min-w-0 space-y-1.5 text-sm font-medium text-text-muted';

  return (
    <div>
      <PageHeader
        title="Equipos"
        subtitle={data ? `${data.total} ${data.total === 1 ? 'registrado' : 'registrados'}` : undefined}
        action={
          <div className="flex gap-2">
            <Button
              variant="secondary"
              className="text-sm"
              onClick={() => void onExport()}
              loading={exporting}
              disabled={!data?.total}
              title="Descargar en Excel los equipos con los filtros actuales"
            >
              <FileSpreadsheet className="size-4" aria-hidden /> Exportar
            </Button>
            {!readOnly && (
              <Link to="/devices/new" className={buttonClass({ className: 'text-sm' })}>
                <Plus className="size-4" aria-hidden /> Nuevo
              </Link>
            )}
          </div>
        }
      />

      <div className="mb-4 space-y-3">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-text-subtle"
              aria-hidden
            />
            <Input
              type="search"
              aria-label="Buscar"
              placeholder="Buscar por serial, MAC, GPON SN, identity o notas"
              className="pl-10"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
          <Button
            variant={scanning ? 'primary' : 'secondary'}
            size="icon"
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
            <p className="text-center text-sm text-text-muted" role="status">
              {lookingUp ? 'Buscando…' : 'Apunta al serial o a la MAC: si el serial existe se abre su ficha.'}
            </p>
          </div>
        )}
        {/* Closed on phones to keep the list in view; open from tablet up. */}
        <details className="group rounded-lg border border-border bg-surface" open={filtersOpenAtStart}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-lg px-4 text-sm font-semibold text-text select-none hover:bg-surface-2 [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-text-muted" aria-hidden />
              Filtros
              {activeFilters > 0 && (
                <span className="font-medium text-brand">
                  ({activeFilters} {activeFilters === 1 ? 'activo' : 'activos'})
                </span>
              )}
            </span>
            <ChevronDown
              className="size-4 text-text-muted transition-transform group-open:rotate-180"
              aria-hidden
            />
          </summary>
          <div className="grid grid-cols-2 gap-3 border-t border-border p-4 sm:grid-cols-3">
            <label className={filterLabel}>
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
            <label className={filterLabel}>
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
            <label className={filterLabel}>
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
            <label className={filterLabel}>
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
            <label className={filterLabel}>
              Desde
              <Input
                type="date"
                value={filters.from}
                max={filters.to || undefined}
                onChange={(e) => setFilter('from', e.target.value)}
              />
            </label>
            <label className={filterLabel}>
              Hasta
              <Input
                type="date"
                value={filters.to}
                min={filters.from || undefined}
                onChange={(e) => setFilter('to', e.target.value)}
              />
            </label>
          </div>
        </details>
      </div>

      <ProgressBar active={isFetching && !isLoading} />
      {isLoading ? (
        <div className="overflow-hidden rounded-lg border border-border bg-surface">
          <SkeletonRows rows={6} />
        </div>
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
          className={cn(
            'divide-y divide-border overflow-hidden rounded-lg border border-border transition-opacity',
            isFetching && 'opacity-70',
          )}
        >
          {data.items.map((d) => (
            <li key={d.id}>
              <Link
                to={`/devices/${d.id}`}
                state={{ fromList: true }}
                className="relative flex min-h-16 items-center gap-3 bg-surface py-3 pr-3 pl-5 transition-colors hover:bg-surface-2 focus-visible:-outline-offset-2"
              >
                {/* Status stripe */}
                <span
                  className={cn('absolute inset-y-0 left-0 w-[3px]', STATUS_STYLES[d.status].solid)}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="serial truncate text-base font-semibold text-text">{d.serial}</p>
                  {/* On phones the date gets its own line so a long model name never hides it. */}
                  <p className="text-sm text-text-subtle sm:truncate">
                    <span className="block truncate sm:inline">
                      {d.model.brand.name} {d.model.name}
                    </span>
                    <span className="hidden sm:inline"> · </span>
                    <span className="block sm:inline">{formatDate(d.createdAt)}</span>
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <StatusBadge status={d.status} />
                  <SourceBadge source={d.source} />
                </div>
                <ChevronRight className="size-5 shrink-0 text-text-subtle" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {data && totalPages > 1 && (
        <div className="mt-4 flex items-center justify-between gap-2">
          <Button
            variant="secondary"
            disabled={filters.page <= 1}
            onClick={() => setFilter('page', String(filters.page - 1))}
          >
            <ChevronLeft className="size-4" aria-hidden /> Anterior
          </Button>
          <span className="text-center text-sm text-text-muted tabular-nums">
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
