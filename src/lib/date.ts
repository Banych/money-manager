import dayjs, { Dayjs } from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';

dayjs.extend(relativeTime);
dayjs.extend(utc);
dayjs.extend(timezone);

export { dayjs, Dayjs };

export function formatISO(date: Date | string | number): string {
  return dayjs(date).format('YYYY-MM-DD');
}

/**
 * 'YYYY-MM-DD HH:mm'. Pass the request's zone (getRequestTimeZone() on the
 * server, handed down as a prop) for anything a server page renders: without
 * it the server prints in its own zone and the browser in the phone's, and
 * React fails hydration (error 418).
 */
export function formatDateTime(
  date: Date | string | number,
  timeZone?: string
): string {
  const d = timeZone ? dayjs(date).tz(timeZone) : dayjs(date);
  return d.format('YYYY-MM-DD HH:mm');
}

export function formatDateTimeISO(date: Date | string | number): string {
  return dayjs(date).toISOString();
}

export function formatRelative(date: Date | string | number): string {
  return dayjs(date).fromNow();
}

export function formatShort(date: Date | string | number): string {
  return dayjs(date).format('DD MMM');
}

export function daysAgo(date: Date | string | number): number {
  return dayjs().diff(dayjs(date), 'day');
}
