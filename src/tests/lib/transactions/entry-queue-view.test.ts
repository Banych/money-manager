import { describe, expect, it } from 'vitest';

import type { FailedEntry } from '@/lib/transactions/entry-queue';
import {
  failedEntryText,
  waitingEntriesText,
} from '@/lib/transactions/entry-queue-view';

const failed = (extra: Partial<FailedEntry> = {}): FailedEntry => ({
  input: {
    amount: 12.5,
    type: 'EXPENSE',
    date: '2026-12-10T10:00:00.000Z',
    accountId: 'acc',
    clientId: 'c1',
  },
  at: 'a',
  preview: { accountName: 'Cash', currency: 'PLN' },
  message: 'Account not found',
  maybeSaved: false,
  ...extra,
});

describe('waitingEntriesText', () => {
  it('counts the waiting entries', () => {
    expect(waitingEntriesText(1)).toBe('1 entry waiting to send');
    expect(waitingEntriesText(3)).toBe('3 entries waiting to send');
  });
});

describe('failedEntryText', () => {
  it("says a refused entry was not saved, with the server's reason", () => {
    expect(failedEntryText(failed())).toBe(
      'An entry made without signal was not saved: Expense PLN 12.50, Cash: Account not found'
    );
  });

  it('says an entry given up after server errors may have been saved', () => {
    expect(
      failedEntryText(
        failed({
          maybeSaved: true,
          message: 'Boom',
          input: { ...failed().input, type: 'INCOME' },
          preview: { accountName: 'Bank', currency: 'EUR' },
        })
      )
    ).toBe(
      'An entry made without signal may have been saved: Income €12.50, Bank. Check Spending before adding it again.'
    );
  });
});
