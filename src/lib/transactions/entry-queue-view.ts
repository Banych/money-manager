import { formatMoney } from '@/lib/format-money';
import type { FailedEntry } from '@/lib/transactions/entry-queue';

/** The banner's line while entries wait. */
export const waitingEntriesText = (count: number): string =>
  `${count} ${count === 1 ? 'entry' : 'entries'} waiting to send`;

/**
 * A given-up entry's line. A refusal was not saved; one given up after
 * server errors may have been (the server may have stored it before
 * failing), so the user is told to look before adding it again.
 */
export function failedEntryText(failed: FailedEntry): string {
  const { input, preview } = failed;
  const what = `${input.type === 'INCOME' ? 'Income' : 'Expense'} ${formatMoney(
    input.amount,
    preview.currency
  )}, ${preview.accountName}`;
  return failed.maybeSaved
    ? `An entry made without signal may have been saved: ${what}. Check Spending before adding it again.`
    : `An entry made without signal was not saved: ${what}: ${failed.message}`;
}
