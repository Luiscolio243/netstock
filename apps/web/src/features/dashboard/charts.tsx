import type { StatsCount } from '@netstock/shared';
import { BarChart3, Table2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Card } from '../../components/ui';
import { cn } from '../../lib/format';

import { CHART, formatCount } from './chart-tokens';

export interface TableRow {
  label: string;
  value: string;
}

/** Card with a title and a chart/table switch, so no figure depends on reading the chart alone. */
export function ChartCard({
  title,
  subtitle,
  rows,
  className,
  children,
}: {
  title: string;
  subtitle?: string;
  rows: TableRow[];
  className?: string;
  children: ReactNode;
}) {
  const [table, setTable] = useState(false);
  return (
    <Card className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-text">{title}</h2>
          {subtitle && <p className="text-sm text-text-muted">{subtitle}</p>}
        </div>
        {/* Segmented chart / table switch: 44 px for touch, 36 px with a mouse. */}
        <div className="inline-flex shrink-0 rounded-md border border-border bg-surface-2 p-0.5" role="group">
          {[
            { asTable: false, label: 'Gráfica', icon: BarChart3 },
            { asTable: true, label: 'Tabla', icon: Table2 },
          ].map(({ asTable, label, icon: Icon }) => (
            <button
              key={label}
              type="button"
              onClick={() => setTable(asTable)}
              aria-pressed={table === asTable}
              className={cn(
                'inline-flex min-h-11 items-center gap-1.5 rounded-sm px-3 text-sm font-medium transition-colors pointer-fine:min-h-9',
                table === asTable ? 'bg-surface-3 text-text' : 'text-text-muted hover:text-text',
              )}
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-border py-8 text-center text-sm text-text-muted">
          Sin datos en este rango
        </p>
      ) : table ? (
        <div className="max-h-80 overflow-auto">
          <table className="w-full text-sm">
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.label}>
                  <td className="py-2 text-text-muted">{r.label}</td>
                  <td className="py-2 text-right font-semibold text-text tabular-nums">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
    </Card>
  );
}

interface TipProps {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<{ value?: unknown; payload?: unknown }>;
}

function Tip({ title, lines }: { title: string; lines: string[] }) {
  return (
    <div className="rounded-md border border-border bg-surface-2 px-3 py-2 text-sm shadow-float">
      <p className="font-semibold text-text">{title}</p>
      {lines.map((l) => (
        <p key={l} className="text-text-muted">
          {l}
        </p>
      ))}
    </div>
  );
}

/**
 * Horizontal bars, one per category, value at the tip. Single series (one hue) unless `colorOf`
 * gives each bar its own reserved color (device status), whose label sits on the axis.
 */
export function HBarChart<T extends StatsCount>({
  data,
  colorOf,
  value = (d) => d.count,
  formatValue = formatCount,
  tooltip,
  domain,
}: {
  data: T[];
  colorOf?: (d: T) => string;
  value?: (d: T) => number;
  formatValue?: (n: number) => string;
  tooltip?: (d: T) => string[];
  domain?: [number, number];
}) {
  const rows = data.map((d) => ({ ...d, value: value(d) }));
  // Category labels stay on one line: size the axis to the longest one (about 7.5 px per character).
  const labelWidth = Math.min(200, Math.max(80, ...rows.map((r) => Math.ceil(r.label.length * 7.5) + 16)));
  return (
    <ResponsiveContainer width="100%" height={rows.length * 34 + 30}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 52, bottom: 0, left: 0 }}>
        <CartesianGrid horizontal={false} stroke={CHART.grid} />
        <XAxis
          type="number"
          allowDecimals={false}
          domain={domain ?? [0, 'auto']}
          tick={{ fill: CHART.axisText, fontSize: 12 }}
          tickFormatter={(n: number) => formatValue(n)}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          type="category"
          dataKey="label"
          width={labelWidth}
          tick={{ fill: CHART.labelText, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          interval={0}
        />
        <Tooltip
          cursor={{ fill: CHART.cursor }}
          content={({ active, payload }: TipProps) => {
            const d = payload?.[0]?.payload as (T & { value: number }) | undefined;
            if (!active || !d) return null;
            return <Tip title={d.label} lines={tooltip ? tooltip(d) : [formatValue(d.value)]} />;
          }}
        />
        <Bar
          dataKey="value"
          barSize={18}
          radius={[0, 4, 4, 0]}
          fill={CHART.series}
          minPointSize={2}
          isAnimationActive={false}
        >
          {colorOf && rows.map((d) => <Cell key={d.label} fill={colorOf(d)} />)}
          <LabelList
            dataKey="value"
            position="right"
            fill={CHART.labelText}
            fontSize={12}
            formatter={(n: unknown) => formatValue(Number(n))}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Registrations over time: 2px line with a 10% wash, crosshair tooltip, no dots until hover. */
export function TimelineChart({
  data,
  formatDate,
  describeBucket,
}: {
  data: Array<{ date: string; count: number }>;
  formatDate: (day: string) => string;
  describeBucket: (day: string) => string;
}) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <CartesianGrid vertical={false} stroke={CHART.grid} />
        <XAxis
          dataKey="date"
          tickFormatter={formatDate}
          tick={{ fill: CHART.axisText, fontSize: 12 }}
          axisLine={{ stroke: CHART.grid }}
          tickLine={false}
          minTickGap={24}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: CHART.axisText, fontSize: 12 }}
          axisLine={false}
          tickLine={false}
          tickFormatter={(n: number) => formatCount(n)}
        />
        <Tooltip
          cursor={{ stroke: CHART.axisText, strokeWidth: 1 }}
          content={({ active, payload, label }: TipProps) =>
            active && payload?.length ? (
              <Tip
                title={describeBucket(String(label))}
                lines={[`${formatCount(Number(payload[0]?.value ?? 0))} registrados`]}
              />
            ) : null
          }
        />
        <Area
          type="monotone"
          dataKey="count"
          stroke={CHART.series}
          strokeWidth={2}
          fill={CHART.series}
          fillOpacity={0.1}
          dot={false}
          activeDot={{ r: 4, stroke: CHART.surface, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
