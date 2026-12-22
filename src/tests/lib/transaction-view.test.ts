import { describe, expect, it } from 'vitest';

import { transactionWhen, deleteEntryQuestion } from '@/lib/transaction-view';

describe('transactionWhen', () => {
  it("shows the day and time in the phone's zone", () => {
    expect(transactionWhen('2026-12-05T23:30:00.000Z', 'Europe/Berlin')).toBe(
      'Sun, 6 Dec 2026, 00:30'
    );
    expect(transactionWhen(new Date('2026-12-05T23:30:00.000Z'), 'UTC')).toBe(
      'Sat, 5 Dec 2026, 23:30'
    );
  });
});

describe('deleteEntryQuestion', () => {
  it('asks about an expense and gives the money back', () => {
    expect(
      deleteEntryQuestion({
        amount: 23.4,
        currency: 'EUR',
        type: 'EXPENSE',
        accountName: 'Cash',
      })
    ).toEqual({
      title: 'Delete this €23.40 expense?',
      detail: "Cash's balance goes back up by €23.40. This can't be undone.",
    });
  });

  it('asks about income and takes it away, in its own currency', () => {
    expect(
      deleteEntryQuestion({
        amount: 1500,
        currency: 'PLN',
        type: 'INCOME',
        accountName: 'Revolut Savings',
      })
    ).toEqual({
      title: 'Delete this PLN 1,500.00 income?',
      detail:
        "Revolut Savings' balance goes down by PLN 1,500.00. This can't be undone.",
    });
  });
});
