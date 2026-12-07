import { describe, expect, it } from 'vitest';

import { infiniteListKey, transactionsKeys } from '@/hooks/useTransactions';

describe('infiniteListKey', () => {
  // The account page and Spending both page through GET /api/transactions;
  // without the account in the key they would share one cache entry.
  it('keeps an account list apart from the household list', () => {
    expect(infiniteListKey({ limit: 20, accountId: 'a1' })).not.toEqual(
      infiniteListKey({ limit: 20 })
    );
    expect(infiniteListKey({ limit: 20, accountId: 'a1' })).not.toEqual(
      infiniteListKey({ limit: 20, accountId: 'a2' })
    );
  });

  it('sits under the lists() prefix, so mutations refetch it', () => {
    const key = infiniteListKey({ limit: 20, accountId: 'a1' });
    expect(key.slice(0, transactionsKeys.lists().length)).toEqual([
      ...transactionsKeys.lists(),
    ]);
  });
});
