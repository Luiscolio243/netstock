import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { fillTimeline, MAX_TIMELINE_POINTS, StatsService } from './stats.service.js';

const TZ = 'America/Mazatlan';
const NOW = new Date('2026-12-09T20:00:00Z'); // 9 dic 13:00 local

describe('fillTimeline', () => {
  it('zero-fills days between the range start and its end', () => {
    const points = fillTimeline(
      [
        { bucket: '2026-12-02', count: 3 },
        { bucket: '2026-12-04', count: 1 },
      ],
      { from: new Date('2026-12-01T07:00:00Z'), to: new Date('2026-12-05T06:59:59Z'), bucket: 'day' },
      TZ,
      NOW,
    );
    expect(points).toEqual([
      { date: '2026-12-01', count: 0 },
      { date: '2026-12-02', count: 3 },
      { date: '2026-12-03', count: 0 },
      { date: '2026-12-04', count: 1 },
    ]);
  });

  it('without a start date, shows at least 12 weeks ending this week', () => {
    const points = fillTimeline([{ bucket: '2026-11-23', count: 2 }], { bucket: 'week' }, TZ, NOW);
    expect(points).toHaveLength(12);
    expect(points[0]).toEqual({ date: '2026-09-21', count: 0 });
    expect(points.find((p) => p.date === '2026-11-23')?.count).toBe(2);
    expect(points.at(-1)).toEqual({ date: '2026-12-07', count: 0 });
  });

  it('without a start date, begins at the first registration when it is older', () => {
    const points = fillTimeline([{ bucket: '2026-10-01', count: 1 }], { bucket: 'day' }, TZ, NOW);
    expect(points[0]).toEqual({ date: '2026-10-01', count: 1 });
    expect(points).toHaveLength(70);
  });

  it('caps the number of points', () => {
    const points = fillTimeline([{ bucket: '2020-01-01', count: 1 }], { bucket: 'day' }, TZ, NOW);
    expect(points).toHaveLength(MAX_TIMELINE_POINTS);
    expect(points.at(-1)?.date).toBe('2026-12-09');
  });

  it('returns nothing when there are no registrations and no range', () => {
    expect(fillTimeline([], { bucket: 'day' }, TZ, NOW)).toEqual([]);
  });
});

describe('StatsService.get', () => {
  const prisma = {
    device: {
      groupBy: vi.fn(({ by }: { by: string[] }) =>
        Promise.resolve(
          by.includes('status')
            ? [
                { modelId: 'm-lhg', status: 'RECOVERED', _count: { _all: 6 } },
                { modelId: 'm-lhg', status: 'NEEDS_NETINSTALL', _count: { _all: 2 } },
                { modelId: 'm-cdata', status: 'RECOVERED', _count: { _all: 1 } },
                { modelId: 'm-cdata', status: 'DAMAGED', _count: { _all: 3 } },
              ]
            : [{ branchId: 'b-lmm', _count: { _all: 12 } }],
        ),
      ),
      count: vi.fn().mockResolvedValue(4),
    },
    deviceModel: {
      findMany: vi.fn().mockResolvedValue([
        { id: 'm-lhg', name: 'LHG 5', brand: { id: 'b-mk', name: 'MikroTik' } },
        { id: 'm-cdata', name: 'ONU genérica', brand: { id: 'b-cd', name: 'Cdata' } },
      ]),
    },
    branch: { findMany: vi.fn().mockResolvedValue([{ id: 'b-lmm', name: 'Los Mochis' }]) },
    $queryRaw: vi.fn().mockResolvedValue([{ bucket: '2026-12-09', count: 12 }]),
  };
  const service = new StatsService(prisma as unknown as PrismaService, { APP_TIME_ZONE: TZ } as Env);

  it('aggregates totals, breakdowns and recovery rate per brand', async () => {
    const stats = await service.get({ bucket: 'day', branchId: 'b-lmm' }, NOW);

    expect(stats.totals).toEqual({ total: 12, recovered: 7, damaged: 3, needsNetinstall: 2, thisMonth: 4 });
    expect(stats.byStatus.map((s) => [s.key, s.count])).toEqual([
      ['RECOVERED', 7],
      ['DAMAGED', 3],
      ['NO_POWER', 0],
      ['NEEDS_NETINSTALL', 2],
      ['E_WASTE', 0],
      ['IN_REVIEW', 0],
    ]);
    expect(stats.byBrand).toEqual([
      { key: 'b-mk', label: 'MikroTik', count: 8 },
      { key: 'b-cd', label: 'Cdata', count: 4 },
    ]);
    expect(stats.byModel[0]).toEqual({ key: 'm-lhg', label: 'MikroTik LHG 5', count: 8 });
    expect(stats.byBranch).toEqual([{ key: 'b-lmm', label: 'Los Mochis', count: 12 }]);
    expect(stats.recoveryByBrand).toEqual([
      { brandId: 'b-mk', brand: 'MikroTik', total: 8, recovered: 6, rate: 0.75 },
      { brandId: 'b-cd', brand: 'Cdata', total: 4, recovered: 1, rate: 0.25 },
    ]);
    expect(stats.timeline).toHaveLength(30);
    expect(stats.timeline.at(-1)).toEqual({ date: '2026-12-09', count: 12 });
    // "This month" keeps the branch filter and starts on the local 1st of December.
    expect(prisma.device.count).toHaveBeenCalledWith({
      where: { branchId: 'b-lmm', createdAt: { gte: new Date('2026-12-01T07:00:00Z') } },
    });
  });
});
