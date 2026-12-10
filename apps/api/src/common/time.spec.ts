import { describe, expect, it } from 'vitest';
import { addDays, localDate, mondayOf, startOfMonth, toWallClock } from './time.js';

const TZ = 'America/Mazatlan'; // UTC-7 all year

describe('time helpers', () => {
  it('puts an evening registration on its local day, not the UTC one', () => {
    const sixPm = new Date('2026-12-10T01:00:00Z'); // 9 dic, 18:00 in Los Mochis
    expect(localDate(sixPm, TZ)).toBe('2026-12-09');
    expect(toWallClock(sixPm, TZ).toISOString()).toBe('2026-12-09T18:00:00.000Z');
  });

  it('computes the local start of the month', () => {
    expect(startOfMonth(new Date('2026-12-01T03:00:00Z'), TZ).toISOString()).toBe('2026-11-01T07:00:00.000Z');
    expect(startOfMonth(new Date('2026-12-09T20:00:00Z'), TZ).toISOString()).toBe('2026-12-01T07:00:00.000Z');
  });

  it('does calendar arithmetic and finds the Monday of a week', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(mondayOf('2026-12-09')).toBe('2026-12-07'); // Wednesday
    expect(mondayOf('2026-12-13')).toBe('2026-12-07'); // Sunday
    expect(mondayOf('2026-12-07')).toBe('2026-12-07');
  });
});
