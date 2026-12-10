import {
  CAPTURE_SOURCES,
  DEVICE_STATUSES,
  SOURCE_LABELS,
  STATUS_LABELS,
  type CaptureSource,
  type DeviceStatus,
} from '@netstock/shared';
import { ChevronLeft, ChevronRight, PackageSearch, Plus, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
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
import { formatDate } from '../../lib/format';
import { useBranches, useBrands, useDevices } from '../../lib/queries';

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
  const [search, setSearch] = useState(filters.q);
  const { data: brands } = useBrands();
  const { data: branches } = useBranches();
  const { data, isLoading, isFetching } = useDevices(filters);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };

  // Debounced search so we do not hit the API on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => {
      if (search !== filters.q) setFilter('q', search.trim());
    }, 300);
    return () => clearTimeout(t);
  }, [search]); // only re-run when the text changes; filters come from the URL

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Equipos"
        subtitle={data ? `${data.total} registrados` : undefined}
        action={
          <Link
            to="/devices/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-500 px-3 py-2 text-sm font-semibold text-slate-950 hover:bg-brand-400"
          >
            <Plus className="size-4" aria-hidden /> Nuevo
          </Link>
        }
      />

      <div className="mb-4 space-y-2">
        <div className="relative">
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
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select
            aria-label="Filtrar por estado"
            value={filters.status}
            onChange={(e) => setFilter('status', e.target.value)}
          >
            <option value="">Todos los estados</option>
            {DEVICE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filtrar por marca"
            value={filters.brandId}
            onChange={(e) => setFilter('brandId', e.target.value)}
          >
            <option value="">Todas las marcas</option>
            {brands?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filtrar por origen"
            value={filters.source}
            onChange={(e) => setFilter('source', e.target.value)}
          >
            <option value="">Todos los orígenes</option>
            {CAPTURE_SOURCES.map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABELS[s]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filtrar por sucursal"
            value={filters.branchId}
            onChange={(e) => setFilter('branchId', e.target.value)}
          >
            <option value="">Todas las sucursales</option>
            {branches?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          <label className="space-y-1 text-xs text-slate-400">
            Desde
            <Input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => setFilter('from', e.target.value)}
            />
          </label>
          <label className="space-y-1 text-xs text-slate-400">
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
