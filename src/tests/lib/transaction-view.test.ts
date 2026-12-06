import { describe, expect, it } from 'vitest';

import { transactionWhen } from '@/lib/transaction-view';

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
