/**
 * Time-zone helpers. Dates are stored in UTC; the dashboard buckets and the Excel export use the
 * branch's wall-clock time (APP_TIME_ZONE), so a device registered at 6 p.m. counts on that day.
 */

const parts = (date: Date, timeZone: string) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  ) as Record<'year' | 'month' | 'day' | 'hour' | 'minute' | 'second', string>;

/** Calendar day (YYYY-MM-DD) of an instant in a time zone. */
export function localDate(date: Date, timeZone: string): string {
  const p = parts(date, timeZone);
  return `${p.year}-${p.month}-${p.day}`;
}

/** local time - UTC at that instant, in milliseconds (e.g. -7 h for America/Mazatlan). */
export function zoneOffsetMs(date: Date, timeZone: string): number {
  const p = parts(date, timeZone);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** A Date whose UTC fields read as the zone's wall-clock time (Excel shows dates without a zone). */
export function toWallClock(date: Date, timeZone: string): Date {
  return new Date(date.getTime() + zoneOffsetMs(date, timeZone));
}

/** Instant when the current month started in the zone. */
export function startOfMonth(now: Date, timeZone: string): Date {
  const [year, month] = localDate(now, timeZone).split('-').map(Number);
  const guess = Date.UTC(year!, month! - 1, 1);
  return new Date(guess - zoneOffsetMs(new Date(guess), timeZone));
}

/** Calendar-day arithmetic on YYYY-MM-DD strings (no time zone involved). */
export function addDays(day: string, days: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d! + days)).toISOString().slice(0, 10);
}

/** Monday of the ISO week that contains the day (same as PostgreSQL date_trunc('week')). */
export function mondayOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const weekday = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay(); // 0 = Sunday
  return addDays(day, -((weekday + 6) % 7));
}
