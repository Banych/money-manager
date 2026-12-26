import {
  categoryBarSegments,
  currencyTileAmountClass,
  pageIsStale,
  entryWhen,
  heroComparison,
  isSuccessfulMutation,
  refreshOnArrival,
  pickHeroCurrency,
  spendingCurrencies,
  tileSpansRow,
} from '@/lib/home';
import { onlyQueued } from '@/lib/shopping/offline-queue';
import { describe, expect, it } from 'vitest';

const month = (currency: string, expenses: number, count = 1) => ({
  currency,
  net: -expenses,
  income: { total: 0, categories: [] },
  expenses: {
    total: expenses,
    categories: [{ category: 'Other', total: expenses, count }],
  },
});

describe('the hero currency', () => {
  it('drops currencies with no spending; ties go alphabetically', () => {
    expect(
      spendingCurrencies([month('USD', 40), month('EUR', 900), month('PLN', 0)])
    ).toEqual(['EUR', 'USD']);
  });

  it('ranks by entries, since amounts in two currencies do not compare', () => {
    // UAH 572.90 is about €13: the larger number is not the larger spending
    expect(
      spendingCurrencies([month('UAH', 572.9, 2), month('EUR', 338.04, 13)])
    ).toEqual(['EUR', 'UAH']);
  });

  it('shows the asked currency only when it has spending', () => {
    expect(pickHeroCurrency(['EUR', 'USD'], 'USD', 'EUR')).toBe('USD');
    expect(pickHeroCurrency(['EUR', 'USD'], 'GBP', 'EUR')).toBe('EUR');
    expect(pickHeroCurrency(['EUR', 'USD'], undefined, 'USD')).toBe('EUR');
    expect(pickHeroCurrency([], 'USD', 'PLN')).toBe('PLN');
    expect(pickHeroCurrency([], undefined, undefined)).toBeNull();
  });
});

describe('heroComparison', () => {
  it('compares with last month by the same day', () => {
    expect(
      heroComparison({
        thisMonth: 1284.5,
        lastMonth: 1410.5,
        lastLabel: 'November',
        currency: 'EUR',
      })
    ).toEqual({ left: 'November by today: €1,410.50', right: '€126.00 less' });
    expect(
      heroComparison({
        thisMonth: 100.1,
        lastMonth: 100,
        lastLabel: 'November',
        currency: 'EUR',
      })
    ).toEqual({ left: 'November by today: €100.00', right: '€0.10 more' });
    expect(
      heroComparison({
        thisMonth: 50,
        lastMonth: 50,
        lastLabel: 'November',
        currency: 'EUR',
      }).right
    ).toBe('Same as November');
    expect(
      heroComparison({
        thisMonth: 50,
        lastMonth: 0,
        lastLabel: 'November',
        currency: 'EUR',
      })
    ).toEqual({ left: 'Nothing spent in November by today', right: null });
  });
});

describe('categoryBarSegments', () => {
  it('splits the bar by category, unnamed ones as "No category"', () => {
    expect(
      categoryBarSegments([
        { category: 'Food & Groceries', total: 75, count: 3 },
        { category: null, total: 25, count: 1 },
        { category: 'Other', total: 0, count: 1 },
      ])
    ).toEqual([
      {
        key: 'Food & Groceries',
        label: 'Food & Groceries',
        color: '#FF8A5B',
        percent: 75,
      },
      { key: 'none', label: 'No category', color: '#A9A3B8', percent: 25 },
    ]);
    expect(categoryBarSegments([])).toEqual([]);
  });

  it('rounds shares to one decimal', () => {
    expect(
      categoryBarSegments([
        { category: 'Transportation', total: 1, count: 1 },
        { category: 'Shopping', total: 2, count: 1 },
      ]).map((s) => s.percent)
    ).toEqual([33.3, 66.7]);
  });
});

describe('entryWhen', () => {
  it("dates an entry by the phone's day", () => {
    const now = new Date('2026-12-05T10:00:00.000Z');
    expect(entryWhen('2026-12-04T23:30:00.000Z', now, 'Europe/Berlin')).toBe(
      'today'
    );
    expect(entryWhen('2026-12-04T23:30:00.000Z', now, 'UTC')).toBe('yesterday');
    expect(entryWhen('2026-12-01T12:00:00.000Z', now, 'UTC')).toBe('1 Dec');
    expect(entryWhen(new Date('2026-01-01T00:00:00.000Z'), now, 'UTC')).toBe(
      '1 Jan'
    );
  });
});

describe('isSuccessfulMutation', () => {
  it('refreshes on a successful mutation only', () => {
    expect(
      isSuccessfulMutation({ type: 'updated', action: { type: 'success' } })
    ).toBe(true);
    expect(
      isSuccessfulMutation({ type: 'updated', action: { type: 'error' } })
    ).toBe(false);
    expect(isSuccessfulMutation({ type: 'added' })).toBe(false);
  });
});

// Parking lot, 2026-12-09: a change that only went into the offline queue
// was counted on the mutation's success and again when the queue sent it.
describe('isSuccessfulMutation and queued answers', () => {
  const success = (onlyQueued: unknown, data: unknown, variables?: unknown) =>
    isSuccessfulMutation({
      type: 'updated',
      action: { type: 'success', data },
      mutation: { options: { meta: { onlyQueued } }, state: { variables } },
    });

  it('does not count a change that only waits in the queue', () => {
    expect(success(onlyQueued.add, null)).toBe(false);
    expect(success(onlyQueued.readd, { item: null, tick: null })).toBe(false);
    expect(success(onlyQueued.finish, { id: null })).toBe(false);
    expect(
      success(
        onlyQueued.lineTick,
        { queued: ['a', 'b'], refused: [] },
        {
          ids: ['a', 'b'],
          checked: true,
        }
      )
    ).toBe(false);
  });

  it('does not count a line tick whose every row was refused or queued', () => {
    expect(
      success(
        onlyQueued.lineTick,
        { queued: ['a'], refused: [{ id: 'b', error: new Error('Gone') }] },
        { ids: ['a', 'b'], checked: true }
      )
    ).toBe(false);
  });

  it('counts a change the server saved', () => {
    expect(success(onlyQueued.add, { id: 'item-1' })).toBe(true);
    expect(
      success(onlyQueued.readd, { item: { id: 'item-1' }, tick: null })
    ).toBe(true);
    expect(success(onlyQueued.finish, { id: 'trip-1' })).toBe(true);
    // Some rows were sent: those are saved.
    expect(
      success(
        onlyQueued.lineTick,
        { queued: ['b'], refused: [] },
        {
          ids: ['a', 'b'],
          checked: true,
        }
      )
    ).toBe(true);
    expect(
      success(
        onlyQueued.lineTick,
        { queued: [], refused: [] },
        {
          ids: ['a'],
          checked: true,
        }
      )
    ).toBe(true);
  });

  it('counts a mutation without the rule as before', () => {
    expect(success(undefined, null)).toBe(true);
  });
});

describe('refreshOnArrival', () => {
  it('renders Home again on returning to it after a saved change', () => {
    // The add modal saves on /transactions/new, then router.back() restores
    // the Home rendered before the change.
    expect(refreshOnArrival('/dashboard', true)).toBe(true);
    expect(refreshOnArrival('/dashboard', false)).toBe(false);
    expect(refreshOnArrival('/transactions/new', true)).toBe(false);
    expect(refreshOnArrival('/accounts', true, '/accounts')).toBe(true);
    expect(refreshOnArrival('/accounts/new', true, '/accounts')).toBe(false);
    expect(refreshOnArrival('/dashboard', true, '/accounts')).toBe(false);
    // The transaction page passes its own path; its edit modal is not it.
    expect(refreshOnArrival('/transactions/t1', true, '/transactions/t1')).toBe(
      true
    );
    expect(
      refreshOnArrival('/transactions/t1/edit', true, '/transactions/t1')
    ).toBe(false);
    // The account page passes its own path.
    expect(refreshOnArrival('/accounts/a1', true, '/accounts/a1')).toBe(true);
    expect(refreshOnArrival('/accounts/a1/edit', true, '/accounts/a1')).toBe(
      false
    );
    expect(refreshOnArrival('/accounts/a1', false, '/accounts/a1')).toBe(false);
  });
});

describe('currencyTileAmountClass', () => {
  it('keeps the large figure for a short amount', () => {
    expect(currencyTileAmountClass('€1,234.50')).toBe('text-2xl');
    expect(currencyTileAmountClass('€19,014.70')).toBe('text-2xl');
  });

  it('steps down for a long one instead of wrapping', () => {
    expect(currencyTileAmountClass('UAH 19,014.70')).toBe('text-xl');
    expect(currencyTileAmountClass('UAH 190,014.70')).toBe('text-lg');
    expect(currencyTileAmountClass('−UAH 19,014.70')).toBe('text-lg');
  });
});

describe('pageIsStale', () => {
  // A page left for another (an entry's page) unmounts; going back restores
  // the render from before, so the count of saved changes is kept per page.
  it('is stale when a change was saved since the page was last shown', () => {
    expect(pageIsStale(3, 4)).toBe(true);
    expect(pageIsStale(4, 4)).toBe(false);
  });

  it('is fresh on the first visit', () => {
    expect(pageIsStale(undefined, 4)).toBe(false);
  });
});

describe('tileSpansRow', () => {
  it('gives an odd last tile the whole row', () => {
    expect([0, 1, 2].map((i) => tileSpansRow(i, 3))).toEqual([
      false,
      false,
      true,
    ]);
    expect([0, 1].map((i) => tileSpansRow(i, 2))).toEqual([false, false]);
    expect(tileSpansRow(0, 1)).toBe(true);
  });
});
