import type { DeviceStatus, StatsResponse } from '@netstock/shared';
import { CalendarPlus, Package, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { STATUS_STYLES } from '../../components/status-colors';
import { Card, EmptyState, Input, PageHeader, ProgressBar, Select, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/format';
import { useBranches, useStats, type StatsFilters } from '../../lib/queries';
import { formatCount } from './chart-tokens';
import { ChartCard, HBarChart, TimelineChart } from './charts';

const TIME_ZONE = 'America/Mazatlan';
const shortDay = new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const longDay = new Intl.DateTimeFormat('es-MX', { dateStyle: 'full', timeZone: 'UTC' });
const asUtcDay = (day: string) => new Date(`${day}T00:00:00Z`);
const percent = (rate: number) => `${Math.round(rate * 100)}%`;

/** Today in the workshop's zone, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(new Date());
const shift = (day: string, days: number) => {
  const d = asUtcDay(day);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

const RANGES: Array<{ label: string; range: () => { from: string; to: string } | null }> = [
  { label: 'Este mes', range: () => ({ from: `${today().slice(0, 8)}01`, to: today() }) },
  { label: '30 días', range: () => ({ from: shift(today(), -29), to: today() }) },
  { label: '12 meses', range: () => ({ from: shift(today(), -364), to: today() }) },
  { label: 'Todo', range: () => null },
];

function StatTile({
  label,
  value,
  icon: Icon,
  iconClass,
  stripe,
  hint,
  featured,
  className,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  iconClass: string;
  /** Status tiles carry the status color as a left stripe; neutral tiles have none. */
  stripe?: string;
  hint?: string;
  /** The total: bigger figure. */
  featured?: boolean;
  className?: string;
}) {
  return (
    <Card tone={featured ? 'raised' : 'default'} className={cn('relative overflow-hidden', className)}>
      {stripe && <span className={cn('absolute inset-y-0 left-0 w-[3px]', stripe)} aria-hidden />}
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-text-muted">{label}</p>
        <Icon className={cn('size-5 shrink-0', iconClass)} aria-hidden />
      </div>
      <p className={cn('mt-1 font-semibold text-text tabular-nums', featured ? 'text-3xl' : 'text-2xl')}>
        {formatCount(value)}
      </p>
      {hint && <p className="mt-0.5 text-xs text-text-subtle">{hint}</p>}
    </Card>
  );
}

function Tiles({ stats }: { stats: StatsResponse }) {
  const { totals } = stats;
  const share = (n: number) => (totals.total ? `${percent(n / totals.total)} del total` : undefined);
  const status = (s: DeviceStatus) => ({
    icon: STATUS_STYLES[s].icon,
    iconClass: STATUS_STYLES[s].text,
    stripe: STATUS_STYLES[s].solid,
  });
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
      <StatTile
        label="Total de equipos"
        value={totals.total}
        icon={Package}
        iconClass="text-brand"
        featured
        className="col-span-2"
      />
      <StatTile
        label="Recuperados"
        value={totals.recovered}
        hint={share(totals.recovered)}
        {...status('RECOVERED')}
      />
      <StatTile label="Dañados" value={totals.damaged} hint={share(totals.damaged)} {...status('DAMAGED')} />
      <StatTile
        label="Requieren Netinstall"
        value={totals.needsNetinstall}
        hint={share(totals.needsNetinstall)}
        {...status('NEEDS_NETINSTALL')}
      />
      <StatTile
        label="Registrados este mes"
        value={totals.thisMonth}
        hint="Mes en curso"
        icon={CalendarPlus}
        iconClass="text-text-muted"
      />
    </div>
  );
}

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const filters: StatsFilters = {
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    branchId: params.get('branchId') ?? '',
    bucket: params.get('bucket') === 'week' ? 'week' : 'day',
  };
  const { data: branches } = useBranches();
  const { data: stats, isLoading, isFetching, error } = useStats(filters);

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace: true });
  };

  const bucketLabel = filters.bucket === 'week' ? 'semana' : 'día';
  const describeBucket = (day: string) =>
    filters.bucket === 'week'
      ? `Semana del ${shortDay.format(asUtcDay(day))}`
      : longDay.format(asUtcDay(day));
  const counts = (rows: StatsResponse['byBrand']) =>
    rows.filter((r) => r.count > 0).map((r) => ({ label: r.label, value: formatCount(r.count) }));

  return (
    <div className="space-y-4">
      <PageHeader title="Panel" subtitle="Resumen del taller de recuperación" />

      <Card className="space-y-4">
        <div
          className="inline-flex max-w-full flex-wrap gap-0.5 rounded-md border border-border bg-surface-2 p-0.5"
          role="group"
          aria-label="Rangos rápidos"
        >
          {RANGES.map(({ label, range }) => {
            const r = range();
            const active = r ? filters.from === r.from && filters.to === r.to : !filters.from && !filters.to;
            return (
              <button
                key={label}
                type="button"
                onClick={() => update({ from: r?.from ?? null, to: r?.to ?? null })}
                className={cn(
                  'min-h-11 rounded-sm px-3.5 text-sm font-medium transition-colors pointer-fine:min-h-9',
                  active ? 'bg-brand text-bg' : 'text-text-muted hover:bg-surface-3 hover:text-text',
                )}
                aria-pressed={active}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <label className="min-w-0 space-y-1.5 text-sm font-medium text-text-muted">
            Desde
            <Input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-medium text-text-muted">
            Hasta
            <Input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-medium text-text-muted">
            Sucursal
            <Select value={filters.branchId} onChange={(e) => update({ branchId: e.target.value })}>
              <option value="">Todas</option>
              {branches?.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </Select>
          </label>
          <label className="min-w-0 space-y-1.5 text-sm font-medium text-text-muted">
            Registros por
            <Select
              value={filters.bucket}
              onChange={(e) => update({ bucket: e.target.value === 'week' ? 'week' : null })}
            >
              <option value="day">Día</option>
              <option value="week">Semana</option>
            </Select>
          </label>
        </div>
      </Card>

      <ProgressBar active={isFetching && !isLoading} />
      {isLoading ? (
        <Spinner />
      ) : error || !stats ? (
        <EmptyState
          tone="error"
          icon={<TriangleAlert className="size-8" />}
          title="No se pudo cargar el panel"
        >
          {error instanceof ApiError ? error.message : null}
        </EmptyState>
      ) : (
        <div className={cn('space-y-4 transition-opacity', isFetching && 'opacity-70')}>
          <Tiles stats={stats} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title={`Registros por ${bucketLabel}`}
              subtitle="Equipos registrados (hora de Los Mochis)"
              className="lg:col-span-2"
              rows={stats.timeline.map((p) => ({
                label: describeBucket(p.date),
                value: formatCount(p.count),
              }))}
            >
              <TimelineChart
                data={stats.timeline}
                formatDate={(day) => shortDay.format(asUtcDay(day))}
                describeBucket={describeBucket}
              />
            </ChartCard>

            <ChartCard
              title="Equipos por estado"
              rows={
                stats.totals.total
                  ? stats.byStatus.map((r) => ({ label: r.label, value: formatCount(r.count) }))
                  : []
              }
            >
              <HBarChart data={stats.byStatus} colorOf={(d) => STATUS_STYLES[d.key as DeviceStatus].hex} />
            </ChartCard>

            <ChartCard
              title="Tasa de recuperación por marca"
              subtitle="Recuperados entre el total de cada marca"
              rows={stats.recoveryByBrand.map((b) => ({
                label: b.brand,
                value: `${percent(b.rate)} (${formatCount(b.recovered)} de ${formatCount(b.total)})`,
              }))}
            >
              <HBarChart
                data={stats.recoveryByBrand.map((b) => ({
                  ...b,
                  key: b.brandId,
                  label: b.brand,
                  count: b.total,
                }))}
                value={(d) => Math.round(d.rate * 100)}
                formatValue={(n) => `${n}%`}
                domain={[0, 100]}
                tooltip={(d) => [
                  `${percent(d.rate)} recuperados`,
                  `${formatCount(d.recovered)} de ${formatCount(d.total)} equipos`,
                ]}
              />
            </ChartCard>

            <ChartCard title="Equipos por marca" rows={counts(stats.byBrand)}>
              <HBarChart data={stats.byBrand} />
            </ChartCard>

            <ChartCard title="Top 10 modelos" rows={counts(stats.byModel)}>
              <HBarChart data={stats.byModel} />
            </ChartCard>

            <ChartCard title="Equipos por sucursal" rows={counts(stats.byBranch)} className="lg:col-span-2">
              <HBarChart data={stats.byBranch} />
            </ChartCard>
          </div>
        </div>
      )}
    </div>
  );
}
