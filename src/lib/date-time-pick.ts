/**
 * The date and time picker's rules: the day comes from the calendar, the time
 * from the phone's own time input (`HH:mm`), both read in the request's zone
 * so the server and the browser show the same value.
 */
import { calendarDate, wallTime, zonedInstant } from '@/lib/time-zone';

export interface PickLimits {
  minDate?: Date;
  maxDate?: Date;
}

/** A time input's value (`HH:mm`, or `HH:mm:ss`), or null if empty or impossible. */
export function parseTimeInput(
  raw: string
): { hour: number; minute: number } | null {
  const match = /^(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/.exec(raw);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

function withinLimits(date: Date, { minDate, maxDate }: PickLimits): boolean {
  if (minDate && date < minDate) return false;
  if (maxDate && date > maxDate) return false;
  return true;
}

/**
 * `value`'s day in `zone` at the typed time, seconds dropped. Null for an
 * empty or impossible time, or one outside the limits: the picker then keeps
 * the old value.
 */
export function withTime(
  value: Date,
  raw: string,
  zone: string,
  limits: PickLimits = {}
): Date | null {
  const time = parseTimeInput(raw);
  if (!time) return null;
  const next = zonedInstant(
    calendarDate(value, zone),
    time.hour,
    time.minute,
    zone
  );
  return withinLimits(next, limits) ? next : null;
}

/**
 * The day picked in the calendar (local midnight, as the calendar hands it
 * over) at `value`'s time in `zone`, or at midnight when there is no value.
 * The calendar hides days past the limits but not the limit's own day, so a
 * time that would cross a limit stops at it.
 */
export function withDay(
  picked: Date,
  value: Date | undefined,
  zone: string,
  { minDate, maxDate }: PickLimits = {}
): Date {
  const day = {
    year: picked.getFullYear(),
    month: picked.getMonth(),
    day: picked.getDate(),
  };
  const time = value ? parseTimeInput(wallTime(value, zone)) : null;
  const next = zonedInstant(day, time?.hour ?? 0, time?.minute ?? 0, zone);
  if (minDate && next < minDate) return minDate;
  if (maxDate && next > maxDate) return maxDate;
  return next;
}
