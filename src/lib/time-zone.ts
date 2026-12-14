/**
 * The phone's own time zone decides "today", a month and "the same day last
 * month" (UI redesign spec, "Settled after the builder check"). The browser
 * sends its zone in the `tz` cookie (`TimeZoneSync` in the root layout);
 * the cookie is untrusted, so every reader goes through
 * {@link resolveTimeZone}, which falls back to UTC.
 *
 * Plain `Intl`, no dayjs: `dayjs().tz().startOf('month')` keeps the offset of
 * the instant it started from, so a month that crosses a clock change would
 * start an hour off.
 */

export const TIME_ZONE_COOKIE = 'tz';

/** The zone if `Intl` knows it, else `'UTC'`. */
export function resolveTimeZone(raw: string | undefined | null): string {
  if (!raw) return 'UTC';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: raw }).resolvedOptions()
      .timeZone;
  } catch {
    return 'UTC';
  }
}

/** The `document.cookie` assignment that stores the zone for a year. */
export function timeZoneCookie(zone: string): string {
  return `${TIME_ZONE_COOKIE}=${zone}; path=/; max-age=31536000; samesite=lax`;
}

/** One cookie's value from a `Cookie` header or `document.cookie`. */
export function readCookie(
  cookieHeader: string,
  name: string
): string | undefined {
  for (const pair of cookieHeader.split(';')) {
    const at = pair.indexOf('=');
    if (at < 0) continue;
    if (pair.slice(0, at).trim() === name) return pair.slice(at + 1).trim();
  }
  return undefined;
}

/** A span of instants; `to` is its last millisecond (the lists' `lte`). */
export interface ZonedRange {
  from: Date;
  to: Date;
  /** The month's English name, "November". */
  label: string;
}

export interface CalendarDate {
  year: number;
  /** 0-based, as `Date.UTC` takes it; may run past 11 or below 0. */
  month: number;
  day: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(zone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(zone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(zone, formatter);
  }
  return formatter;
}

/** The wall clock in `zone` at `instant`, read as if it were UTC. */
function wallClockAsUtc(instant: number, zone: string): number {
  const parts: Record<string, number> = {};
  for (const part of formatterFor(zone).formatToParts(new Date(instant))) {
    if (part.type !== 'literal') parts[part.type] = Number(part.value);
  }
  return Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
}

/**
 * The instant whose wall clock in `zone` reads `wall` (a time read as UTC).
 * A wall time the clock skips (Havana's midnight on 2026-03-08, 02:30 on a
 * spring-forward night) moves forward to the matching time after the jump.
 */
function wallToInstant(wall: number, zone: string): number {
  // The offset at the wall time read as UTC can differ from the offset at the
  // real instant across a clock change; a second pass settles it.
  const guess = wall - (wallClockAsUtc(wall, zone) - wall);
  const offset = wallClockAsUtc(guess, zone) - guess;
  const instant = wall - offset;
  // Skipped: `instant` reads earlier than asked; move on by the gap.
  const shown = wallClockAsUtc(instant, zone);
  return shown < wall ? instant + (wall - shown) : instant;
}

/** The instant of `hour`:`minute` on a calendar date in `zone`. */
export function zonedInstant(
  { year, month, day }: CalendarDate,
  hour: number,
  minute: number,
  zone: string
): Date {
  return new Date(
    wallToInstant(Date.UTC(year, month, day, hour, minute), zone)
  );
}

/** The wall clock in `zone` at `instant`, as `HH:mm` (a time input's value). */
export function wallTime(instant: Date, zone: string): string {
  const wall = new Date(wallClockAsUtc(instant.getTime(), zone));
  return `${pad(wall.getUTCHours())}:${pad(wall.getUTCMinutes())}`;
}

/** The calendar date in `zone` at `now`. */
export function calendarDate(now: Date, zone: string): CalendarDate {
  const wall = new Date(wallClockAsUtc(now.getTime(), zone));
  return {
    year: wall.getUTCFullYear(),
    month: wall.getUTCMonth(),
    day: wall.getUTCDate(),
  };
}

/**
 * The first instant of a calendar date in `zone`. Where the clock skips
 * midnight (Havana on 2026-03-08 goes from 23:59:59 to 01:00), that is the
 * instant of the jump.
 */
function startOfDay({ year, month, day }: CalendarDate, zone: string): Date {
  return new Date(wallToInstant(Date.UTC(year, month, day), zone));
}

/** Three-letter month names (en-GB's short September is "Sept"). */
export const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** The calendar day in `zone` at `instant` for people: "14 Dec 2026". */
export function dayLabel(instant: Date, zone: string): string {
  const { year, month, day } = calendarDate(instant, zone);
  return `${day} ${SHORT_MONTHS[month]} ${year}`;
}

/** The calendar day in `zone` at `instant`, as `YYYY-MM-DD`. */
export function localDay(instant: Date, zone: string): string {
  const { year, month, day } = calendarDate(instant, zone);
  return `${year}-${pad(month + 1)}-${pad(day)}`;
}

/** A `YYYY-MM-DD` day in `zone`, from its first to its last millisecond. */
export function dayRange(day: string, zone: string): { from: Date; to: Date } {
  const [year, month, date] = day.split('-').map(Number);
  const from = startOfDay({ year, month: month - 1, day: date }, zone);
  const next = startOfDay({ year, month: month - 1, day: date + 1 }, zone);
  return { from, to: new Date(next.getTime() - 1) };
}

function monthLabel(year: number, month: number): string {
  return new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-GB', {
    month: 'long',
    timeZone: 'UTC',
  });
}

const daysIn = (year: number, month: number) =>
  new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

/** The month `now` falls in, in `zone`. */
export function zonedMonth(now: Date, zone: string): ZonedRange {
  const { year, month } = calendarDate(now, zone);
  return monthRange(year, month, zone);
}

/**
 * A calendar month in `zone`, from its first to its last millisecond;
 * `month` is 0-based and may run past 11 or below 0.
 */
export function monthRange(
  year: number,
  month: number,
  zone: string
): ZonedRange {
  const first = new Date(Date.UTC(year, month, 1));
  const from = startOfDay({ year, month, day: 1 }, zone);
  const next = startOfDay({ year, month: month + 1, day: 1 }, zone);
  return {
    from,
    to: new Date(next.getTime() - 1),
    label: monthLabel(first.getUTCFullYear(), first.getUTCMonth()),
  };
}

/**
 * Last month from its 1st to the end of today's day number, in `zone`; the
 * day is clamped to last month's length (31 March compares with 1 to 28
 * February).
 */
export function sameDayLastMonth(now: Date, zone: string): ZonedRange {
  const today = calendarDate(now, zone);
  const last = new Date(Date.UTC(today.year, today.month - 1, 1));
  const year = last.getUTCFullYear();
  const month = last.getUTCMonth();
  const day = Math.min(today.day, daysIn(year, month));
  const from = startOfDay({ year, month, day: 1 }, zone);
  const after = startOfDay({ year, month, day: day + 1 }, zone);
  return {
    from,
    to: new Date(after.getTime() - 1),
    label: monthLabel(year, month),
  };
}

const dayMs = (day: string) => Date.parse(`${day}T00:00:00.000Z`);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** `day` (`YYYY-MM-DD`) moved by `n` calendar days. */
export function addDays(day: string, n: number): string {
  return isoDay(dayMs(day) + n * 86_400_000);
}

/** The Monday of the week `day` falls in; weeks run Monday to Sunday. */
export function weekStart(day: string): string {
  const weekday = new Date(dayMs(day)).getUTCDay(); // 0 is Sunday
  return addDays(day, -((weekday + 6) % 7));
}

/** The week starting on `monday`, from its first to its last millisecond in `zone`. */
export function weekRange(
  monday: string,
  zone: string
): { from: Date; to: Date } {
  return {
    from: dayRange(monday, zone).from,
    to: dayRange(addDays(monday, 6), zone).to,
  };
}

/**
 * Whether `raw` is a real calendar day written as `YYYY-MM-DD`, from 1970 on:
 * `Date.UTC` reads years 0–99 as 1900–1999, and year 0 formats as `-000001`.
 */
export function isCalendarDay(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw) || raw < '1970') return false;
  const ms = dayMs(raw);
  return !isNaN(ms) && isoDay(ms) === raw;
}
