import { calendarDate, monthRange } from '@/lib/time-zone';

/**
 * A calendar month for the report, in the phone's zone (UI redesign spec,
 * "Settled after the builder check"), so its numbers match Home and Spending.
 * `from` is its first instant and `to` its last millisecond, matching the
 * transaction list's inclusive `from`/`to` filter.
 */
export interface Month {
  /** `YYYY-MM`, as in the report's `?month=`. */
  key: string;
  from: Date;
  to: Date;
  previous: string;
  next: string;
  /** "December 2026". */
  label: string;
  /** "Dec". */
  shortLabel: string;
  /** The month `now` falls in. */
  current: boolean;
  /** Whether `previous` is a month `parseMonth()` accepts (from 1970). */
  hasPrevious: boolean;
  /**
   * Whether to offer `next`: only before the month `now` falls in, as a
   * month still to come has no entries to show.
   */
  hasNext: boolean;
}

const FIRST_YEAR = 1970;

// en-GB's short September is "Sept"; the trend's columns want three letters.
const SHORT_NAMES = [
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

const KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

const keyOf = (year: number, monthIndex: number) => {
  const date = new Date(Date.UTC(year, monthIndex, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
};

/**
 * The month `?month=` names, else the current one in `zone` (a bad value
 * too). Years before 1970 are refused, as `Date.UTC` reads 0–99 as 19xx.
 */
export function parseMonth(
  param: string | undefined,
  now: Date,
  zone: string
): Month {
  const today = calendarDate(now, zone);
  const match = param ? KEY.exec(param) : null;
  const valid = match !== null && Number(match[1]) >= FIRST_YEAR;
  const year = valid ? Number(match[1]) : today.year;
  const monthIndex = valid ? Number(match[2]) - 1 : today.month;

  return monthAt(year, monthIndex, today, zone);
}

function monthAt(
  year: number,
  monthIndex: number,
  today: { year: number; month: number },
  zone: string
): Month {
  const range = monthRange(year, monthIndex, zone);
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const y = first.getUTCFullYear();
  const m = first.getUTCMonth();
  return {
    key: keyOf(y, m),
    from: range.from,
    to: range.to,
    previous: keyOf(y, m - 1),
    next: keyOf(y, m + 1),
    label: first.toLocaleDateString('en-GB', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }),
    shortLabel: SHORT_NAMES[m],
    current: y === today.year && m === today.month,
    hasPrevious: y > FIRST_YEAR || m > 0,
    hasNext: y < today.year || (y === today.year && m < today.month),
  };
}

/** Whether `parseMonth()` opens this `YYYY-MM` key as itself (from 1970). */
export function isReportMonth(key: string): boolean {
  return KEY.test(key) && Number(key.slice(0, 4)) >= FIRST_YEAR;
}

/**
 * The `n` months ending with `month`, oldest first, built directly (not
 * re-parsed), so a month before 1970 in the trend is still that month.
 */
export function monthsEndingWith(
  month: Month,
  n: number,
  now: Date,
  zone: string
): Month[] {
  const [year, monthNumber] = month.key.split('-').map(Number);
  const today = calendarDate(now, zone);
  return Array.from({ length: n }, (_, i) =>
    monthAt(year, monthNumber - n + i, today, zone)
  );
}
