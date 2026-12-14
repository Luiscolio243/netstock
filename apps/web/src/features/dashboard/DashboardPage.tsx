import type { DeviceStatus, StatsResponse } from '@netstock/shared';
import { CalendarPlus, CheckCircle2, HardDrive, Package, TriangleAlert, XCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Card, EmptyState, Input, PageHeader, Select, Spinner } from '../../components/ui';
import { ApiError } from '../../lib/api';
import { cn } from '../../lib/format';
import { useBranches, useStats, type StatsFilters } from '../../lib/queries';
import { formatCount } from './chart-tokens';
import { ChartCard, HBarChart, TimelineChart } from './charts';

/** Reserved status colors (same family as the status badges); each bar is also labeled on the axis. */
const STATUS_COLORS: Record<DeviceStatus, string> = {
  RECOVERED: '#34d399',
  DAMAGED: '#f87171',
  NO_POWER: '#fb923c',
  NEEDS_NETINSTALL: '#fbbf24',
  E_WASTE: '#94a3b8',
  IN_REVIEW: '#a78bfa',
};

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
  icon,
  tone,
  hint,
  className,
}: {
  label: string;
  value: number;
  icon: ReactNode;
  tone: string;
  hint?: string;
  className?: string;
}) {
  return (
    <Card className={cn('flex items-start gap-3', className)}>
      <span className={cn('rounded-xl p-2', tone)} aria-hidden>
        {icon}
      </span>
      <div className="min-w-0">
        <p className="text-xs text-slate-400">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{formatCount(value)}</p>
        {hint && <p className="text-[11px] text-slate-500">{hint}</p>}
      </div>
    </Card>
  );
}

function Tiles({ stats }: { stats: StatsResponse }) {
  const { totals } = stats;
  const share = (n: number) => (totals.total ? `${percent(n / totals.total)} del total` : undefined);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      <StatTile
        label="Total de equipos"
        value={totals.total}
        icon={<Package className="size-5" />}
        tone="bg-brand-500/15 text-brand-300"
      />
      <StatTile
        label="Recuperados"
        value={totals.recovered}
        hint={share(totals.recovered)}
        icon={<CheckCircle2 className="size-5" />}
        tone="bg-emerald-500/15 text-emerald-300"
      />
      <StatTile
        label="Dañados"
        value={totals.damaged}
        hint={share(totals.damaged)}
        icon={<XCircle className="size-5" />}
        tone="bg-red-500/15 text-red-300"
      />
      <StatTile
        label="Requieren Netinstall"
        value={totals.needsNetinstall}
        hint={share(totals.needsNetinstall)}
        icon={<HardDrive className="size-5" />}
        tone="bg-amber-500/15 text-amber-300"
      />
      <StatTile
        label="Registrados este mes"
        value={totals.thisMonth}
        hint="Mes en curso"
        icon={<CalendarPlus className="size-5" />}
        tone="bg-slate-700/60 text-slate-200"
        className="col-span-2 lg:col-span-1"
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

      <Card className="space-y-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Rangos rápidos">
          {RANGES.map(({ label, range }) => {
            const r = range();
            const active = r ? filters.from === r.from && filters.to === r.to : !filters.from && !filters.to;
            return (
              <button
                key={label}
                type="button"
                onClick={() => update({ from: r?.from ?? null, to: r?.to ?? null })}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium',
                  active ? 'bg-brand-500 text-slate-950' : 'bg-slate-800 text-slate-300 hover:bg-slate-700',
                )}
                aria-pressed={active}
              >
                {label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Desde
            <Input
              type="date"
              value={filters.from}
              max={filters.to || undefined}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
            Hasta
            <Input
              type="date"
              value={filters.to}
              min={filters.from || undefined}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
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
          <label className="min-w-0 space-y-1 text-xs text-slate-400">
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

      {isLoading ? (
        <Spinner />
      ) : error || !stats ? (
        <EmptyState icon={<TriangleAlert className="size-8" />} title="No se pudo cargar el panel">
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
              <HBarChart data={stats.byStatus} colorOf={(d) => STATUS_COLORS[d.key as DeviceStatus]} />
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
