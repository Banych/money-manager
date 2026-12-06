import { readableTextOn } from '@/lib/colors';
import { entryWhen } from '@/lib/home';
import { addDays, dayRange, localDay } from '@/lib/time-zone';
import type { CurrencyBalance } from '@/lib/transactions/totals';

/**
 * The accounts list's rules (UI redesign spec, Accounts list), kept out of
 * the components so Vitest can test them.
 */

/**
 * Account colours: derived from the id, so no schema change is needed. Each
 * is at least 3:1 against both the white and the dark card, so the balance
 * line shows in either.
 */
export const ACCOUNT_PALETTE = [
  '#4C66F0',
  '#1E8A50',
  '#D9622B',
  '#6B57E8',
  '#0E8AA0',
  '#D6336C',
  '#B07800',
  '#5E8A12',
] as const;

/** An account's colour, the same on every load and every phone. */
export function accountColor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return ACCOUNT_PALETTE[hash % ACCOUNT_PALETTE.length];
}

/** The account's tile: its first letter on its colour, in readable text. */
export function accountTile(
  id: string,
  name: string
): { letter: string; background: string; foreground: '#000000' | '#FFFFFF' } {
  const background = accountColor(id);
  return {
    letter: name.trim().charAt(0).toUpperCase() || '?',
    background,
    foreground: readableTextOn(background),
  };
}

/**
 * The points of a small line chart (an SVG `polyline`) of `values`, oldest
 * first, in a `width` × `height` box with `pad` kept free at top and
 * bottom. A flat series is drawn across the middle.
 */
export function sparklinePoints(
  values: number[],
  width: number,
  height: number,
  pad = 2
): string {
  if (values.length === 0) return '';
  const low = Math.min(...values);
  const high = Math.max(...values);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const round = (n: number) => Math.round(n * 10) / 10;
  return values
    .map((value, i) => {
      const y =
        high === low
          ? height / 2
          : pad + ((high - value) / (high - low)) * (height - 2 * pad);
      return `${round(i * step)},${round(y)}`;
    })
    .join(' ');
}

/**
 * The last millisecond of each of the `n` days up to today in `zone`,
 * oldest first: the points of an account's balance line.
 */
export function lastDayEnds(now: Date, zone: string, n = 30): Date[] {
  const today = localDay(now, zone);
  return Array.from(
    { length: n },
    (_, i) => dayRange(addDays(today, i - n + 1), zone).to
  );
}

/** "Last entry today", "Last entry 3 Dec", or "No entries yet". */
export function lastEntryLabel(
  lastEntry: Date | string | null,
  now: Date,
  zone: string
): string {
  return lastEntry
    ? `Last entry ${entryWhen(lastEntry, now, zone)}`
    : 'No entries yet';
}

export interface CurrencyGroup<A> {
  currency: string;
  total: number;
  accounts: A[];
}

/**
 * Accounts by currency, in the order of `balances` (the currency with the
 * most accounts first), each group with its total from the database.
 */
export function groupByCurrency<A extends { currency: string }>(
  accounts: A[],
  balances: CurrencyBalance[]
): CurrencyGroup<A>[] {
  return balances
    .map((b) => ({
      currency: b.currency,
      total: b.balance,
      accounts: accounts.filter((a) => a.currency === b.currency),
    }))
    .filter((group) => group.accounts.length > 0);
}
