import { describe, expect, it } from 'vitest';

import { transactionsKeys } from '@/hooks/useTransactions';

describe('transactionsKeys.totals', () => {
  // Every transaction mutation invalidates lists(); the dashboard totals
  // refresh after a change only while their key sits under that prefix.
  it('sits under the lists() prefix', () => {
    const key = transactionsKeys.totals({ from: 'a', to: 'b' });
    expect(key.slice(0, transactionsKeys.lists().length)).toEqual([
      ...transactionsKeys.lists(),
    ]);
  });
});
