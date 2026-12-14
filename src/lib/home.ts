import type { OnlyQueued } from '@/lib/change-count';
import { categoryColor } from '@/lib/colors';
import { formatMoney } from '@/lib/format-money';
import { calendarDate } from '@/lib/time-zone';
import type {
  CategoryTotal,
  CurrencyCategoryTotals,
} from '@/lib/transactions/totals';

/**
 * Home's rules (UI redesign spec, Home), kept out of the components so
 * Vitest can test them.
 */

const expenseCount = (t: CurrencyCategoryTotals) =>
  t.expenses.categories.reduce((sum, c) => sum + c.count, 0);

/**
 * Currencies with spending this month, the one with the most expense entries
 * first: amounts in two currencies do not compare (UAH 572.90 is less than
 * €338.04), so "the most spending" is read as the most entries.
 */
export function spendingCurrencies(totals: CurrencyCategoryTotals[]): string[] {
  return totals
    .filter((t) => t.expenses.total > 0)
    .sort(
      (a, b) =>
        expenseCount(b) - expenseCount(a) ||
        a.currency.localeCompare(b.currency)
    )
    .map((t) => t.currency);
}

/**
 * The hero's currency: the one `?currency=` asks for when it has spending,
 * else the one with the most expense entries, else `fallback` (the household's main
 * balance currency), else none.
 */
export function pickHeroCurrency(
  spending: string[],
  requested: string | undefined,
  fallback: string | undefined
): string | null {
  if (requested && spending.includes(requested)) return requested;
  return spending[0] ?? fallback ?? null;
}

/**
 * The line under the hero's bar: last month by the same day, and the gap as
 * "€12.00 more" or "less" (never "over", which the Report uses for
 * spending past income).
 */
export function heroComparison(p: {
  thisMonth: number;
  lastMonth: number;
  lastLabel: string;
  currency: string;
}): { left: string; right: string | null } {
  if (p.lastMonth <= 0) {
    return { left: `Nothing spent in ${p.lastLabel} by today`, right: null };
  }
  const left = `${p.lastLabel} by today: ${formatMoney(p.lastMonth, p.currency)}`;
  const gap = Math.round((p.thisMonth - p.lastMonth) * 100) / 100;
  if (gap === 0) return { left, right: `Same as ${p.lastLabel}` };
  const amount = formatMoney(Math.abs(gap), p.currency);
  return { left, right: `${amount} ${gap < 0 ? 'less' : 'more'}` };
}

export interface BarSegment {
  key: string;
  label: string;
  color: string;
  /** Share of the bar, to one decimal. */
  percent: number;
}

/** The hero bar: one segment per expense category with spending. */
export function categoryBarSegments(categories: CategoryTotal[]): BarSegment[] {
  const spent = categories.filter((c) => c.total > 0);
  const sum = spent.reduce((total, c) => total + c.total, 0);
  return spent.map((c) => ({
    key: c.category ?? 'none',
    label: c.category ?? 'No category',
    color: categoryColor(c.category, 'EXPENSE'),
    percent: Math.round((c.total / sum) * 1000) / 10,
  }));
}

const dayKey = (d: { year: number; month: number; day: number }) =>
  Date.UTC(d.year, d.month, d.day);

/** "today", "yesterday" or "3 Dec", by the calendar day in `zone`. */
export function entryWhen(
  date: Date | string,
  now: Date,
  zone: string
): string {
  const entry = calendarDate(new Date(date), zone);
  const today = dayKey(calendarDate(now, zone));
  const day = dayKey(entry);
  if (day === today) return 'today';
  if (day === today - 86_400_000) return 'yesterday';
  const monthName = new Date(day).toLocaleDateString('en-GB', {
    month: 'short',
    timeZone: 'UTC',
  });
  return `${entry.day} ${monthName}`;
}

/**
 * Whether a server page at `page` (Home by default) renders again on
 * arriving at `pathname`: a change saved while a modal covered it (on
 * `/transactions/new` or `/accounts/new`) is not in the page that
 * `router.back()` restores.
 */
export function refreshOnArrival(
  pathname: string,
  changedSinceRender: boolean,
  page = '/dashboard'
): boolean {
  return changedSinceRender && pathname === page;
}

/**
 * A mutation cache event after which Home renders again: a success, unless
 * its `meta.onlyQueued` says the change only waits in the offline queue.
 */
export function isSuccessfulMutation(event: {
  type: string;
  action?: { type: string; data?: unknown };
  mutation?: {
    options: { meta?: Record<string, unknown> };
    state: { variables?: unknown };
  };
}): boolean {
  if (event.type !== 'updated' || event.action?.type !== 'success') {
    return false;
  }
  const onlyQueued = event.mutation?.options.meta?.onlyQueued;
  return !(
    typeof onlyQueued === 'function' &&
    (onlyQueued as OnlyQueued)(
      event.action.data,
      event.mutation?.state.variables
    )
  );
}

/**
 * The size of a currency tile's amount, by the formatted string's length: a
 * half-width tile on a 390px phone holds about 10 characters at text-2xl
 * ("€19,014.70"), so a longer amount ("UAH 19,014.70") steps down instead of
 * wrapping onto two lines.
 */
export function currencyTileAmountClass(
  formatted: string
): 'text-2xl' | 'text-xl' | 'text-lg' {
  if (formatted.length <= 10) return 'text-2xl';
  if (formatted.length <= 13) return 'text-xl';
  return 'text-lg';
}

/**
 * Whether a page should render again on arrival: a change was saved since it
 * was last shown (`seen`, the count of saved changes then; `changes`, the
 * count now). Undefined on the first visit, which is fresh.
 */
export function pageIsStale(
  seen: number | undefined,
  changes: number
): boolean {
  return seen !== undefined && seen < changes;
}

/** Home's balance tiles sit two to a row; an odd last one takes the row. */
export function tileSpansRow(index: number, count: number): boolean {
  return count % 2 === 1 && index === count - 1;
}
