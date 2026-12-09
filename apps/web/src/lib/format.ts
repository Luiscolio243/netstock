/** Los Mochis, Sinaloa. Dates are stored in UTC and shown in local workshop time. */
const TIME_ZONE = 'America/Mazatlan';

const dateTime = new Intl.DateTimeFormat('es-MX', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: TIME_ZONE,
});
const dateOnly = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeZone: TIME_ZONE });

export const formatDateTime = (iso: string) => dateTime.format(new Date(iso));
export const formatDate = (iso: string) => dateOnly.format(new Date(iso));

export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ');
}
