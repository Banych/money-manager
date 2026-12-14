/** The transaction page's rules, kept out of the page so Vitest can test them. */

import { formatMoney } from '@/lib/format-money';

/**
 * When an entry happened, in the phone's zone: "Sun, 6 Dec 2026, 00:30".
 * The page renders it on the server only, so it cannot differ on hydration.
 */
export function transactionWhen(date: Date | string, zone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  }).format(new Date(date));
}

/** "Cash's", "Revolut Savings'": the account's name as an owner. */
function possessive(name: string): string {
  const trimmed = name.trim();
  return /s$/i.test(trimmed) ? `${trimmed}'` : `${trimmed}'s`;
}

/**
 * The entry delete dialog's question and what it changes: "Delete this
 * €23.40 expense?" and "Cash's balance goes back up by €23.40. This can't be
 * undone." Deleting an expense gives the money back; deleting income takes
 * it away.
 */
export function deleteEntryQuestion(entry: {
  amount: number;
  currency: string;
  type: 'INCOME' | 'EXPENSE';
  accountName: string;
}): { title: string; detail: string } {
  const amount = formatMoney(Math.abs(entry.amount), entry.currency);
  const kind = entry.type === 'INCOME' ? 'income' : 'expense';
  const change = entry.type === 'INCOME' ? 'goes down' : 'goes back up';
  return {
    title: `Delete this ${amount} ${kind}?`,
    detail: `${possessive(entry.accountName)} balance ${change} by ${amount}. This can't be undone.`,
  };
}
