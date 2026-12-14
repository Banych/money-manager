import type { TransactionType } from '@/generated/prisma';
import { categoryColor } from '@/lib/colors';
import { formatMoney } from '@/lib/format-money';
import { pickHeroCurrency } from '@/lib/home';
import type { WeekTotals } from '@/lib/queries/transactions';
import { dayLabel } from '@/lib/spending';
import { addDays, isCalendarDay, localDay, weekStart } from '@/lib/time-zone';

/**
 * The Spending week strip's rules (UI redesign spec, Spending), kept out of
 * the component so Vitest can test them. A week is named by its Monday,
 * `YYYY-MM-DD`, in the phone's zone.
 */

/** The Monday of this week in `zone`. */
export function currentWeek(now: Date, zone: string): string {
  return weekStart(localDay(now, zone));
}

/**
 * The strip's week after the server renders again for a new week: a strip
 * left on the old "this week" moves to the new one; any other week stays.
 */
export function followCurrentWeek(
  week: string,
  previousCurrent: string,
  nextCurrent: string
): string {
  return week === previousCurrent ? nextCurrent : week;
}

/**
 * The week `?week=` asks for: any day of it, read as its Monday; a value
 * that is not a day, or a week still to come, gives this week.
 */
export function weekFromParam(
  raw: string | undefined,
  now: Date,
  zone: string
): string {
  const current = currentWeek(now, zone);
  if (!raw || !isCalendarDay(raw)) return current;
  const week = weekStart(raw);
  return week > current ? current : week;
}

/** `?week=`'s value: none for this week, so the plain URL means "now". */
export function weekParam(week: string, current: string): string | undefined {
  return week === current ? undefined : week;
}

const asDate = (day: string) => new Date(`${day}T00:00:00.000Z`);
const monthName = (day: string) =>
  asDate(day).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
const dateOf = (day: string) => asDate(day).getUTCDate();

/**
 * "This week, 1–7 Dec", "Last week, 23–29 Nov", "22–28 Dec 2025"; a week
 * outside this year that spans two years names both: "29 Dec 2025 – 4 Jan
 * 2026".
 */
export function weekLabel(week: string, now: Date, zone: string): string {
  const sunday = addDays(week, 6);
  const sameMonth = week.slice(0, 7) === sunday.slice(0, 7);
  const today = localDay(now, zone);
  const year = today.slice(0, 4);
  const [startYear, endYear] = [week.slice(0, 4), sunday.slice(0, 4)];
  const withYears = startYear !== year || endYear !== year;
  const end = `${dateOf(sunday)} ${monthName(sunday)}${withYears ? ` ${endYear}` : ''}`;
  const range = sameMonth
    ? `${dateOf(week)}–${end}`
    : `${dateOf(week)} ${monthName(week)}${
        withYears && startYear !== endYear ? ` ${startYear}` : ''
      } – ${end}`;
  const current = weekStart(today);
  if (week === current) return `This week, ${range}`;
  if (week === addDays(current, -7)) return `Last week, ${range}`;
  return range;
}

/** Currencies with entries this week, the one with the most entries first. */
export function weekCurrencies(totals: WeekTotals): string[] {
  const counts = new Map<string, number>();
  for (const d of totals.days) {
    if (d.total > 0) {
      counts.set(d.currency, (counts.get(d.currency) ?? 0) + d.count);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([currency]) => currency);
}

/**
 * The strip's currency: the list's currency filter when set (with or without
 * entries), else the one picked on the strip, else Home's rule (the most
 * entries); null when the week has none.
 */
export function stripCurrency(
  totals: WeekTotals,
  filterCurrency: string | undefined,
  picked: string | undefined
): string | null {
  if (filterCurrency) return filterCurrency;
  return pickHeroCurrency(weekCurrencies(totals), picked, undefined);
}

export interface StripSegment {
  key: string;
  color: string;
  /** Height as a share of the strip's tallest day, to one decimal. */
  percent: number;
}

export interface StripBar {
  day: string;
  /** "M", "T", … */
  letter: string;
  /** "Today, Sun 6: €12.30", for screen readers. */
  label: string;
  isToday: boolean;
  /** A day still to come: drawn empty. */
  isFuture: boolean;
  /** A day gone by with nothing in it: a thin baseline, so "nothing" reads
   *  apart from "not yet". */
  isEmptyPast: boolean;
  total: number;
  /** Bottom up, the categories in the same order on every bar. */
  segments: StripSegment[];
}

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/** The week's total and seven bars in `currency`, stacked by category colour. */
export function weekBars(
  totals: WeekTotals,
  currency: string | null,
  now: Date,
  zone: string
): { total: number; bars: StripBar[] } {
  const rows = totals.days.filter((d) => d.currency === currency);
  const byCategory = new Map<string | null, number>();
  for (const r of rows) {
    byCategory.set(r.category, (byCategory.get(r.category) ?? 0) + r.total);
  }
  // The biggest category of the week at the bottom of every bar.
  const order = [...byCategory.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] ?? '').localeCompare(b[0] ?? ''))
    .map(([category]) => category);

  const today = localDay(now, zone);
  const days = LETTERS.map((_, i) => addDays(totals.week, i));
  const dayTotal = (day: string) =>
    rows.filter((r) => r.day === day).reduce((sum, r) => sum + r.total, 0);
  const tallest = Math.max(0, ...days.map(dayTotal));

  const bars = days.map((day, i): StripBar => {
    const total = Math.round(dayTotal(day) * 100) / 100;
    return {
      day,
      letter: LETTERS[i],
      label: `${dayLabel(day, now, zone)}: ${
        currency ? formatMoney(total, currency) : 'nothing'
      }`,
      isToday: day === today,
      isFuture: day > today,
      isEmptyPast: day <= today && total <= 0,
      total,
      segments: order.flatMap((category) => {
        const amount = rows
          .filter((r) => r.day === day && r.category === category)
          .reduce((sum, r) => sum + r.total, 0);
        if (amount <= 0) return [];
        return [
          {
            key: category ?? 'none',
            color: categoryColor(category, totals.type as TransactionType),
            percent: Math.round((amount / tallest) * 1000) / 10,
          },
        ];
      }),
    };
  });
  const total =
    Math.round(rows.reduce((sum, r) => sum + r.total, 0) * 100) / 100;
  return { total, bars };
}

/** Whether the week after `week` has begun (the "next" arrow). */
export function hasNextWeek(week: string, current: string): boolean {
  return week < current;
}

/** A sideways swipe of at least 50px, mostly sideways; right goes back in time. */
export function swipeDirection(
  dx: number,
  dy: number
): 'previous' | 'next' | null {
  if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy) * 1.5) return null;
  return dx > 0 ? 'previous' : 'next';
}

/** The id of a day's group in the list, the target of a tap on its bar. */
export const dayAnchorId = (day: string) => `day-${day}`;

/**
 * The next step of a jump to `target`: scroll once its group is loaded,
 * load another page while older entries remain and the oldest loaded day is
 * still after it, else give up (the day has no entries in the list).
 */
export function jumpStep(
  target: string,
  loadedDays: string[],
  hasNextPage: boolean
): 'scroll' | 'load' | 'missing' {
  if (loadedDays.includes(target)) return 'scroll';
  const oldest = loadedDays.at(-1);
  if (hasNextPage && (oldest === undefined || oldest > target)) return 'load';
  return 'missing';
}

/**
 * Whether the strip shrinks to its header: a loaded week with nothing in the
 * strip's currency (no bars to look at, and the list starts higher up).
 */
export function weekIsEmpty(total: number, currency: string | null): boolean {
  return currency === null || total <= 0;
}

/**
 * The empty strip's line: "Nothing yet this week" until the week is over.
 * While another week loads the strip still holds this one's empty answer, so
 * it says so rather than state a fact about the week on its way.
 */
export function emptyWeekText(
  week: string,
  currentWeek: string,
  income: boolean,
  loading = false
): string {
  if (loading) return 'Loading…';
  if (week === currentWeek) {
    return income ? 'No income yet this week' : 'Nothing yet this week';
  }
  return income ? 'No income' : 'Nothing spent';
}
