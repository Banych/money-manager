import { categoryColor } from '@/lib/colors';
import { formatMoney } from '@/lib/format-money';
import { signedPercent } from '@/lib/percent';
import { spendingCurrencies } from '@/lib/home';
import type {
  CategoryTotal,
  CurrencyCategoryTotals,
} from '@/lib/transactions/totals';

/**
 * The Report's rules (UI redesign spec, Report), kept out of the components
 * so Vitest can test them.
 */

/**
 * The month's currencies for the chips: those with spending first, the one
 * with the most expense entries leading (Home's rule), then income-only ones.
 */
export function reportCurrencies(totals: CurrencyCategoryTotals[]): string[] {
  const spending = spendingCurrencies(totals);
  const rest = totals
    .map((t) => t.currency)
    .filter((currency) => !spending.includes(currency))
    .sort((a, b) => a.localeCompare(b));
  return [...spending, ...rest];
}

export interface CategoryChange {
  /** "+12%", "−4%", "0%" or "new". */
  label: string;
  /** More than last time: shown in the rise colour. */
  rise: boolean;
}

/**
 * A category against last time: "new" when nothing was spent in it then,
 * else the change in whole percent.
 */
export function categoryChange(
  total: number,
  previous: number | undefined
): CategoryChange {
  if (!previous || previous <= 0) return { label: 'new', rise: true };
  const percent = Math.round(((total - previous) / previous) * 100);
  if (percent === 0) return { label: '0%', rise: false };
  return {
    label: signedPercent(percent, 0),
    rise: percent > 0,
  };
}

export interface CategoryRow {
  key: string;
  /** null: entries without a category. */
  category: string | null;
  label: string;
  total: number;
  color: string;
  /** Width of its bar against the largest category, to one decimal. */
  share: number;
  change: CategoryChange;
}

/** Expense categories, largest first, each with its bar and change. */
export function categoryRows(
  current: CategoryTotal[],
  previous: CategoryTotal[]
): CategoryRow[] {
  const spent = current.filter((c) => c.total > 0);
  const largest = Math.max(0, ...spent.map((c) => c.total));
  const before = new Map(previous.map((c) => [c.category, c.total]));
  return spent.map((c) => ({
    key: c.category ?? 'none',
    category: c.category,
    label: c.category ?? 'No category',
    total: c.total,
    color: categoryColor(c.category, 'EXPENSE'),
    share: largest > 0 ? Math.round((c.total / largest) * 1000) / 10 : 0,
    change: categoryChange(c.total, before.get(c.category)),
  }));
}

/**
 * The hero's line under the bar: income, and what is left or how much more
 * went out than came in. With no income in this currency nothing is said on
 * the right: the household may be paid in another one, so spending past an
 * empty income is not an overspend.
 */
export function heroFooter(
  income: number,
  net: number,
  currency: string
): { income: string; left: string | null } {
  let left: string | null = null;
  if (income > 0) {
    left =
      net < 0
        ? `Spent ${formatMoney(Math.abs(net), currency)} more than came in`
        : `Left ${formatMoney(net, currency)}`;
  }
  return { income: `Income ${formatMoney(income, currency)}`, left };
}

export interface TrendMonth {
  key: string;
  /** "Dec". */
  label: string;
  /** The month's expenses, summed in `Decimal` on the server. */
  total: number;
  categories: CategoryTotal[];
}

export interface TrendColumn {
  key: string;
  label: string;
  total: number;
  /** Height against the tallest month, to one decimal. */
  height: number;
  selected: boolean;
  /** Bottom to top, largest category first; each a share of the column. */
  segments: {
    key: string;
    label: string;
    color: string;
    total: number;
    percent: number;
  }[];
}

/** The six-month trend: one stacked column of expenses per month. */
export function trendColumns(
  months: TrendMonth[],
  selected: string
): TrendColumn[] {
  const tallest = Math.max(0, ...months.map((m) => m.total));
  return months.map((m) => {
    return {
      key: m.key,
      label: m.label,
      total: m.total,
      height: tallest > 0 ? Math.round((m.total / tallest) * 1000) / 10 : 0,
      selected: m.key === selected,
      segments: m.categories
        .filter((c) => c.total > 0)
        .map((c) => ({
          key: c.category ?? 'none',
          label: c.category ?? 'No category',
          color: categoryColor(c.category, 'EXPENSE'),
          total: c.total,
          percent: Math.round((c.total / m.total) * 1000) / 10,
        })),
    };
  });
}

/** A trend column read aloud: the month, its total and each category. */
export function trendColumnLabel(
  column: TrendColumn,
  currency: string
): string {
  const head = `${column.label}: ${formatMoney(column.total, currency)}`;
  if (column.segments.length === 0) return head;
  const parts = column.segments.map(
    (s) => `${s.label} ${formatMoney(s.total, currency)}`
  );
  return `${head}, ${parts.join(', ')}`;
}

/**
 * The report's address for a month and currency. Linked with a plain `<a>`,
 * a full page load: between two addresses of one page that differ only in
 * the search part, and with a `loading.tsx`, Next 15.5's client router
 * sometimes never shows the answer, so a `Link` tap did nothing (measured
 * on 15.5.29 and 15.5.31, 2026-12-23). Home's currency chips are the same.
 */
export function reportHref(month: string, currency: string | null): string {
  const params = new URLSearchParams({ month });
  if (currency) params.set('currency', currency);
  return `/reports?${params}`;
}
