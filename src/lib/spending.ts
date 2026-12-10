import { DEFAULT_CATEGORIES } from '@/constants/categories';
import type { TransactionType } from '@/generated/prisma';
import { authorName, type TransactionAuthor } from '@/lib/author';
import { formatSignedMoney } from '@/lib/format-money';
import type { DayTotal } from '@/lib/queries/transactions';
import { calendarDate, localDay } from '@/lib/time-zone';
import { transferSideTitle } from '@/lib/transfers/view';
import type { TransactionTotals } from '@/lib/transactions/totals';
import { transactionQuerySchema } from '@/lib/validators/transaction.query.validator';

/**
 * The Spending list's rules (UI redesign spec, Spending), kept out of the
 * components so Vitest can test them.
 */

/** The list's filters, as the URL and `GET /api/transactions` take them. */
export interface SpendingFilters {
  type?: TransactionType;
  category?: string;
  /** Entries with no category ("No category"); never set with `category`. */
  uncategorized?: true;
  /** The account's currency; set only by the monthly report's links. */
  currency?: string;
  from?: Date;
  to?: Date;
  search?: string;
}

const FILTER_KEYS = [
  'type',
  'category',
  'uncategorized',
  'currency',
  'from',
  'to',
  'search',
] as const;

/** Drops the keys whose value is `undefined`. */
function clean(filters: SpendingFilters): SpendingFilters {
  return Object.fromEntries(
    Object.entries(filters).filter(([, value]) => value !== undefined)
  ) as SpendingFilters;
}

/**
 * The filters in a page's search params; a value that does not parse is
 * dropped, and so is a category next to `uncategorized` (the server ignores
 * it, so its chip would lie).
 */
export function filtersFromParams(
  params: Record<string, string | undefined>
): SpendingFilters {
  const shape = transactionQuerySchema.shape;
  const filters = clean(
    Object.fromEntries(
      FILTER_KEYS.map((key) => [
        key,
        shape[key].safeParse(
          key === 'search' ? params.search?.trim() || undefined : params[key]
        ).data,
      ])
    )
  );
  return filters.uncategorized
    ? clean({ ...filters, category: undefined })
    : filters;
}

/** Whether any filter is set (the Spending list's total line shows then). */
export function isFiltered(filters: SpendingFilters): boolean {
  return filtersToQuery(filters) !== '';
}

/** The filters as a query string, empty when none is set. */
export function filtersToQuery(filters: SpendingFilters): string {
  const params = new URLSearchParams();
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value === undefined) continue;
    params.set(
      key,
      value instanceof Date ? value.toISOString() : value === true ? '1' : value
    );
  }
  return params.toString();
}

const typeOf = (category: string, current?: TransactionType) => {
  if (current && DEFAULT_CATEGORIES[current].includes(category)) return current;
  return (Object.keys(DEFAULT_CATEGORIES) as TransactionType[]).find((type) =>
    DEFAULT_CATEGORIES[type].includes(category)
  );
};

/** Picking a category also picks its type (the current one if it has it). */
export function pickCategory(
  filters: SpendingFilters,
  category: string
): SpendingFilters {
  return clean({
    ...filters,
    type: typeOf(category, filters.type) ?? filters.type,
    category,
    uncategorized: undefined,
  });
}

/** "No category": the entries without one, under the type already picked. */
export function pickNoCategory(filters: SpendingFilters): SpendingFilters {
  return clean({ ...filters, category: undefined, uncategorized: true });
}

/** Picking a type drops a category it does not have. */
export function pickType(
  filters: SpendingFilters,
  type: TransactionType | undefined
): SpendingFilters {
  const keep =
    !type ||
    !filters.category ||
    DEFAULT_CATEGORIES[type].includes(filters.category);
  return clean({
    ...filters,
    type,
    category: keep ? filters.category : undefined,
  });
}

export type ChipKey = 'category' | 'dates' | 'currency' | 'search';

const shortDate = (instant: Date, zone: string) => {
  const { year, month, day } = calendarDate(instant, zone);
  const name = new Date(Date.UTC(year, month, 1)).toLocaleDateString('en-GB', {
    month: 'short',
    timeZone: 'UTC',
  });
  return `${day} ${name}`;
};

/** The removable chips for the filters set; the type has its own toggle. */
export function activeChips(
  filters: SpendingFilters,
  zone: string
): { key: ChipKey; label: string }[] {
  const chips: { key: ChipKey; label: string }[] = [];
  if (filters.uncategorized) {
    chips.push({ key: 'category', label: 'No category' });
  } else if (filters.category) {
    chips.push({ key: 'category', label: filters.category });
  }
  const { from, to } = filters;
  if (from || to) {
    const label =
      from && to
        ? `${shortDate(from, zone)} – ${shortDate(to, zone)}`
        : from
          ? `From ${shortDate(from, zone)}`
          : `Until ${shortDate(to!, zone)}`;
    chips.push({ key: 'dates', label });
  }
  if (filters.currency) {
    chips.push({ key: 'currency', label: `${filters.currency} only` });
  }
  if (filters.search) {
    chips.push({ key: 'search', label: `“${filters.search}”` });
  }
  return chips;
}

/** The filters without one chip's (both dates for the dates chip). */
export function withoutChip(
  filters: SpendingFilters,
  key: ChipKey
): SpendingFilters {
  if (key === 'dates')
    return clean({ ...filters, from: undefined, to: undefined });
  if (key === 'category')
    return clean({ ...filters, category: undefined, uncategorized: undefined });
  return clean({ ...filters, [key]: undefined });
}

const DAY_MS = 86_400_000;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00.000Z`);

/** "Today, Fri 5", "Yesterday, Thu 4", "Wed 3", "Mon 30 Nov", "Wed 31 Dec 2025". */
export function dayLabel(day: string, now: Date, zone: string): string {
  const date = new Date(dayNumber(day));
  const today = localDay(now, zone);
  const weekday = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    timeZone: 'UTC',
  });
  const short = `${weekday} ${date.getUTCDate()}`;
  const gap = dayNumber(today) - dayNumber(day);
  if (gap === 0) return `Today, ${short}`;
  if (gap === DAY_MS) return `Yesterday, ${short}`;
  if (day.slice(0, 7) === today.slice(0, 7)) return short;
  const month = date.toLocaleDateString('en-GB', {
    month: 'short',
    timeZone: 'UTC',
  });
  return day.slice(0, 4) === today.slice(0, 4)
    ? `${short} ${month}`
    : `${short} ${month} ${day.slice(0, 4)}`;
}

/** Expenses and income per currency, never summed across. */
function moneyLine(
  totals: { currency: string; expenses: number; income: number }[]
): string {
  return totals
    .flatMap((t) => [
      ...(t.expenses > 0
        ? [formatSignedMoney(t.expenses, t.currency, 'out')]
        : []),
      ...(t.income > 0 ? [formatSignedMoney(t.income, t.currency, 'in')] : []),
    ])
    .join(' · ');
}

/** A day header's total: expenses and income per currency, never summed across. */
export function dayTotalLine(totals: DayTotal[]): string {
  return moneyLine(totals);
}

/**
 * The filtered list's total line: how many entries were summed, then each
 * currency's money out and in. `listed` is the list's own count. Without a
 * type or "No category" the list shows transfer sides the sums leave out;
 * then a larger `listed` says so. Under those filters no side is listed, so
 * a difference is only a count read a moment apart, and is not explained.
 */
export function listTotalLine(
  totals: TransactionTotals,
  listed: number,
  filters: Pick<SpendingFilters, 'type' | 'uncategorized'>
): string {
  const count = `${totals.count} ${totals.count === 1 ? 'entry' : 'entries'}`;
  const showsTransfers = !filters.type && !filters.uncategorized;
  const note =
    showsTransfers && listed > totals.count ? ', transfers left out' : '';
  return [`${count}${note}`, moneyLine(totals.currencies)]
    .filter(Boolean)
    .join(' · ');
}

export interface DayGroup<T> {
  day: string;
  label: string;
  /** The whole day's total from the server, not the rows loaded so far. */
  total: string;
  rows: T[];
}

/** The loaded rows by day in `zone`, in their order, each with its day's total. */
export function groupByDay<T extends { date: Date | string }>(
  rows: T[],
  totals: DayTotal[],
  now: Date,
  zone: string
): DayGroup<T>[] {
  const groups: DayGroup<T>[] = [];
  for (const row of rows) {
    const day = localDay(new Date(row.date), zone);
    let group = groups.at(-1);
    if (group?.day !== day) {
      group = {
        day,
        label: dayLabel(day, now, zone),
        total: dayTotalLine(totals.filter((t) => t.day === day)),
        rows: [],
      };
      groups.push(group);
    }
    group.rows.push(row);
  }
  return groups;
}

/** The transfer a listed row is a side of, as the list route sends it. */
export interface EntryTransfer {
  id: string;
  direction: 'out' | 'in';
  otherAccountName: string | null;
}

/**
 * A row's second line: category · account · author, skipping what is
 * missing; a transfer side shows its note instead of a category. The
 * account page leaves its own account out (`account: false`).
 */
export function entryDetail(
  entry: {
    category: string | null;
    description?: string | null;
    account: { name: string };
    user?: TransactionAuthor;
    transfer?: EntryTransfer | null;
  },
  options: { account?: boolean } = {}
): string {
  const account = options.account === false ? null : entry.account.name;
  const first = entry.transfer ? entry.description : entry.category;
  return [first, account, authorName(entry.user)].filter(Boolean).join(' · ');
}

/**
 * An entry's title: its description, else its category, else a
 * placeholder; a transfer side is titled by the other account.
 */
export function entryTitle(entry: {
  description: string | null;
  category: string | null;
  transfer?: EntryTransfer | null;
}): string {
  if (entry.transfer) return transferSideTitle(entry.transfer);
  return entry.description || entry.category || 'No description';
}

/**
 * The day totals of every loaded page, one per day and currency. A day split
 * across two pages comes with both; either answer is the whole day.
 */
export function mergeDayTotals(pages: { days?: DayTotal[] }[]): DayTotal[] {
  const days = new Map<string, DayTotal>();
  for (const page of pages) {
    for (const day of page.days ?? []) {
      days.set(`${day.day} ${day.currency}`, day);
    }
  }
  return [...days.values()];
}

/**
 * The page after `lastPage`, or none: read from the server's page count, so
 * a list whose last page is exactly full offers no empty "Show more".
 */
export function nextListPage(lastPage: {
  page: number;
  pages: number;
}): number | undefined {
  return lastPage.page < lastPage.pages ? lastPage.page + 1 : undefined;
}
