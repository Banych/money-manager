import { describe, expect, it } from 'vitest';

import { infiniteListKey, transactionsKeys } from '@/hooks/useTransactions';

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

  // The server splits day totals in the `tz` cookie's zone: after the zone
  // changes, the old zone's cached first page must not be reused.
  it('keeps one zone apart from another', () => {
    expect(
      infiniteListKey({ limit: 20, timeZone: 'Europe/Warsaw' })
    ).not.toEqual(infiniteListKey({ limit: 20, timeZone: 'America/New_York' }));
  });

  it('sits under the lists() prefix, so mutations refetch it', () => {
    const key = infiniteListKey({ limit: 20, accountId: 'a1' });
    expect(key.slice(0, transactionsKeys.lists().length)).toEqual([
      ...transactionsKeys.lists(),
    ]);
  });
});
