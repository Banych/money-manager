import dayjs, { Dayjs } from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { calendarDate, SHORT_MONTHS, wallTime } from '@/lib/time-zone';

dayjs.extend(relativeTime);
dayjs.extend(utc);
dayjs.extend(timezone);

export { dayjs, Dayjs };

export function formatISO(date: Date | string | number): string {
  return dayjs(date).format('YYYY-MM-DD');
}

export function formatDateTimeISO(date: Date | string | number): string {
  return dayjs(date).toISOString();
}

export function formatRelative(date: Date | string | number): string {
  return dayjs(date).fromNow();
}

/**
 * A day for lists: "4 Dec", in `timeZone`. Pass the request's zone
 * (getRequestTimeZone() on the server, handed down as a prop): a client
 * component rendered on the server too would otherwise print the server's
 * day and the phone's, and near midnight React fails hydration (error 418).
 */
export function formatShort(
  date: Date | string | number,
  timeZone: string
): string {
  const { month, day } = calendarDate(new Date(date), timeZone);
  return `${day} ${SHORT_MONTHS[month]}`;
}

/** A day and time for a heading: "14 Dec, 18:59", in `timeZone`. */
export function formatShortDateTime(
  date: Date | string | number,
  timeZone: string
): string {
  return `${formatShort(date, timeZone)}, ${wallTime(new Date(date), timeZone)}`;
}

export function daysAgo(date: Date | string | number): number {
  return dayjs().diff(dayjs(date), 'day');
}
