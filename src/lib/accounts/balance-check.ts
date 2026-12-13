import { formatMoney } from '@/lib/format-money';
import { entryWhen } from '@/lib/home';
import { localDay } from '@/lib/time-zone';
import { parseAmountInput } from '@/lib/transaction-entry';

/** A match older than this many days flags the account again. */
export const STALE_DAYS = 7;

/**
 * One check as screens read it. Numbers are for display only: the server
 * works out `difference` (bank − app) in Decimal, and 0 is a match.
 */
export interface CheckSummary {
  checkedAt: Date | string;
  bankBalance: number;
  appBalance: number;
  difference: number;
  currency: string;
  /** Who checked, as authorName() gives it. */
  by: string;
}

const dayNumber = (instant: Date, zone: string) =>
  Date.parse(`${localDay(instant, zone)}T00:00:00Z`) / 86_400_000;

/** Whole calendar days in `zone` from the check's day to today's. */
export function daysSince(date: Date | string, now: Date, zone: string) {
  return dayNumber(now, zone) - dayNumber(new Date(date), zone);
}

/**
 * The account's check status from its newest check: "Matched 2 days ago",
 * "Off by €3.20 (3 Dec)", "Not checked for 9 days" or "Not checked yet".
 * Flagged when the newest check is a mismatch or a match is more than
 * STALE_DAYS days old. An account never checked is not flagged: nothing
 * has gone wrong yet, so it reads neutral, not as an alarm. A match before a mismatch changes
 * nothing, so only the newest check is read.
 */
export function checkStatus(
  latest: CheckSummary | null,
  now: Date,
  zone: string
): { label: string; flagged: boolean } {
  if (!latest) return { label: 'Not checked yet', flagged: false };
  if (latest.difference !== 0) {
    return {
      label: `Off by ${formatMoney(Math.abs(latest.difference), latest.currency)} (${entryWhen(latest.checkedAt, now, zone)})`,
      flagged: true,
    };
  }
  const days = daysSince(latest.checkedAt, now, zone);
  if (days > STALE_DAYS) {
    return { label: `Not checked for ${days} days`, flagged: true };
  }
  if (days <= 0) return { label: 'Matched today', flagged: false };
  if (days === 1) return { label: 'Matched yesterday', flagged: false };
  return { label: `Matched ${days} days ago`, flagged: false };
}

/**
 * The entry that would close the gap: income when the bank shows more than
 * the app, an expense when it shows less; null on a match.
 */
export function missingEntryPrefill(
  check: Pick<CheckSummary, 'difference'>
): { type: 'INCOME' | 'EXPENSE'; amount: number } | null {
  if (check.difference === 0) return null;
  return check.difference > 0
    ? { type: 'INCOME', amount: check.difference }
    : { type: 'EXPENSE', amount: -check.difference };
}

/**
 * The bank's figure as typed: parseAmountInput()'s rules (a comma or a point,
 * at most two decimals) with a leading minus allowed, since a credit card
 * owes. Undefined when empty or not a number.
 */
export function parseBankFigure(text: string): number | undefined {
  const trimmed = text.trim();
  const negative = /^[-−]/.test(trimmed);
  const value = parseAmountInput(negative ? trimmed.slice(1) : trimmed);
  if (value === undefined || Number.isNaN(value)) return undefined;
  return negative && value !== 0 ? -value : value;
}

/** The result line after saving: "Matches. Saved." or how far apart. */
export function checkResultText(check: CheckSummary): string {
  if (check.difference === 0) return 'Matches. Saved.';
  const gap = formatMoney(Math.abs(check.difference), check.currency);
  const app = formatMoney(check.appBalance, check.currency);
  return check.difference > 0
    ? `The app shows ${app}, ${gap} less than the bank.`
    : `The app shows ${app}, ${gap} more than the bank.`;
}
