import { Inject, Injectable } from '@nestjs/common';
import {
  DEVICE_STATUSES,
  STATUS_LABELS,
  type BrandRecovery,
  type StatsCount,
  type StatsQuery,
  type StatsResponse,
} from '@netstock/shared';
import { ENV, type Env } from '../config/env.js';
import { addDays, localDate, mondayOf, startOfMonth } from '../common/time.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** The timeline never returns more points than this (older buckets are dropped). */
export const MAX_TIMELINE_POINTS = 400;
/** Without a start date the chart still shows at least this many buckets, so it reads as a trend. */
export const MIN_TIMELINE_POINTS = { day: 30, week: 12 } as const;

const byCountDesc = (a: StatsCount, b: StatsCount) => b.count - a.count || a.label.localeCompare(b.label);

/**
 * Dashboard numbers, aggregated in PostgreSQL: the client never downloads the devices themselves.
 * Every figure honours the date range and branch filters except "thisMonth", which is always the
 * current calendar month (still filtered by branch).
 */
@Injectable()
export class StatsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async get(query: StatsQuery, now = new Date()): Promise<StatsResponse> {
    const timeZone = this.env.APP_TIME_ZONE;
    const where: Prisma.DeviceWhereInput = { branchId: query.branchId };
    if (query.from || query.to) where.createdAt = { gte: query.from, lte: query.to };

    const [byModelStatus, byBranchRows, thisMonth, timelineRows] = await Promise.all([
      this.prisma.device.groupBy({ by: ['modelId', 'status'], where, _count: { _all: true } }),
      this.prisma.device.groupBy({ by: ['branchId'], where, _count: { _all: true } }),
      this.prisma.device.count({
        where: { branchId: query.branchId, createdAt: { gte: startOfMonth(now, timeZone) } },
      }),
      this.timelineRows(query, timeZone),
    ]);

    const [models, branches] = await Promise.all([
      this.prisma.deviceModel.findMany({
        where: { id: { in: [...new Set(byModelStatus.map((r) => r.modelId))] } },
        select: { id: true, name: true, brand: { select: { id: true, name: true } } },
      }),
      this.prisma.branch.findMany({
        where: { id: { in: byBranchRows.map((r) => r.branchId) } },
        select: { id: true, name: true },
      }),
    ]);
    const modelById = new Map(models.map((m) => [m.id, m]));

    const statusCount = new Map<string, number>();
    const modelCount = new Map<string, number>();
    const brands = new Map<string, BrandRecovery>();
    for (const row of byModelStatus) {
      const n = row._count._all;
      statusCount.set(row.status, (statusCount.get(row.status) ?? 0) + n);
      modelCount.set(row.modelId, (modelCount.get(row.modelId) ?? 0) + n);
      const brand = modelById.get(row.modelId)?.brand ?? { id: 'unknown', name: 'Sin marca' };
      const entry = brands.get(brand.id) ?? {
        brandId: brand.id,
        brand: brand.name,
        total: 0,
        recovered: 0,
        rate: 0,
      };
      entry.total += n;
      if (row.status === 'RECOVERED') entry.recovered += n;
      brands.set(brand.id, entry);
    }
    const recoveryByBrand = [...brands.values()]
      .map((b) => ({ ...b, rate: b.total ? b.recovered / b.total : 0 }))
      .sort((a, b) => b.total - a.total || a.brand.localeCompare(b.brand));

    const total = [...statusCount.values()].reduce((sum, n) => sum + n, 0);
    const branchName = new Map(branches.map((b) => [b.id, b.name]));

    return {
      totals: {
        total,
        recovered: statusCount.get('RECOVERED') ?? 0,
        damaged: statusCount.get('DAMAGED') ?? 0,
        needsNetinstall: statusCount.get('NEEDS_NETINSTALL') ?? 0,
        thisMonth,
      },
      byStatus: DEVICE_STATUSES.map((s) => ({
        key: s,
        label: STATUS_LABELS[s],
        count: statusCount.get(s) ?? 0,
      })),
      byBrand: recoveryByBrand
        .map((b) => ({ key: b.brandId, label: b.brand, count: b.total }))
        .sort(byCountDesc),
      byModel: [...modelCount.entries()]
        .map(([id, count]) => {
          const m = modelById.get(id);
          return { key: id, label: m ? `${m.brand.name} ${m.name}` : 'Modelo desconocido', count };
        })
        .sort(byCountDesc)
        .slice(0, 10),
      byBranch: byBranchRows
        .map((r) => ({
          key: r.branchId,
          label: branchName.get(r.branchId) ?? 'Sucursal desconocida',
          count: r._count._all,
        }))
        .sort(byCountDesc),
      timeline: fillTimeline(timelineRows, query, timeZone, now),
      recoveryByBrand,
      bucket: query.bucket,
      timeZone,
    };
  }

  /** Registrations per local day/week; date_trunc('week') starts on Monday. */
  private timelineRows(query: StatsQuery, timeZone: string) {
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    // createdAt is a UTC timestamp without zone: compare against UTC wall-clock values.
    const utc = (d: Date) => Prisma.sql`(${d.toISOString()}::timestamptz AT TIME ZONE 'UTC')`;
    if (query.branchId) conditions.push(Prisma.sql`"branchId" = ${query.branchId}`);
    if (query.from) conditions.push(Prisma.sql`"createdAt" >= ${utc(query.from)}`);
    if (query.to) conditions.push(Prisma.sql`"createdAt" <= ${utc(query.to)}`);
    const unit = query.bucket === 'week' ? Prisma.sql`'week'` : Prisma.sql`'day'`;
    return this.prisma.$queryRaw<Array<{ bucket: string; count: number }>>`
      SELECT to_char(date_trunc(${unit}, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}), 'YYYY-MM-DD') AS bucket,
             count(*)::int AS count
      FROM "Device"
      WHERE ${Prisma.join(conditions, ' AND ')}
      GROUP BY 1
      ORDER BY 1`;
  }
}

/**
 * Zero-fills the buckets between the start of the range (or the first registration) and its end
 * (or today), so the chart shows quiet days as 0 instead of skipping them.
 */
export function fillTimeline(
  rows: Array<{ bucket: string; count: number }>,
  query: Pick<StatsQuery, 'from' | 'to' | 'bucket'>,
  timeZone: string,
  now: Date,
): Array<{ date: string; count: number }> {
  const step = query.bucket === 'week' ? 7 : 1;
  const align = (day: string) => (query.bucket === 'week' ? mondayOf(day) : day);
  const end = align(localDate(query.to && query.to < now ? query.to : now, timeZone));
  const minStart = addDays(end, -(MIN_TIMELINE_POINTS[query.bucket] - 1) * step);
  const first = query.from ? localDate(query.from, timeZone) : rows[0]?.bucket;
  if (!first) return [];
  let start = align(first);
  if (!query.from && minStart < start) start = minStart;
  const earliest = addDays(end, -(MAX_TIMELINE_POINTS - 1) * step);
  if (start < earliest) start = earliest;

  const counts = new Map(rows.map((r) => [r.bucket, Number(r.count)]));
  const points: Array<{ date: string; count: number }> = [];
  for (let day = start; day <= end; day = addDays(day, step)) {
    points.push({ date: day, count: counts.get(day) ?? 0 });
  }
  return points;
}
