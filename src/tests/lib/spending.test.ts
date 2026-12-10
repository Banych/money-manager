import { describe, expect, it } from 'vitest';

import {
  activeChips,
  dayLabel,
  dayTotalLine,
  entryDetail,
  entryTitle,
  filtersFromParams,
  filtersToQuery,
  groupByDay,
  isFiltered,
  listTotalLine,
  mergeDayTotals,
  nextListPage,
  pickCategory,
  pickNoCategory,
  pickType,
  withoutChip,
} from '@/lib/spending';

const now = new Date('2026-12-05T10:00:00.000Z'); // Saturday 5 December
const zone = 'Europe/Berlin';

describe('dayLabel', () => {
  it('names today and yesterday, then the weekday and date', () => {
    expect(dayLabel('2026-12-05', now, zone)).toBe('Today, Sat 5');
    expect(dayLabel('2026-12-04', now, zone)).toBe('Yesterday, Fri 4');
    expect(dayLabel('2026-12-03', now, zone)).toBe('Thu 3');
    expect(dayLabel('2026-11-30', now, zone)).toBe('Mon 30 Nov');
    expect(dayLabel('2025-12-31', now, zone)).toBe('Wed 31 Dec 2025');
  });

  it("takes today from the phone's zone", () => {
    const lateFriday = new Date('2026-12-05T23:30:00.000Z'); // Sun 00:30 in Berlin
    expect(dayLabel('2026-12-06', lateFriday, zone)).toBe('Today, Sun 6');
    expect(dayLabel('2026-12-05', lateFriday, 'UTC')).toBe('Today, Sat 5');
  });
});

describe('dayTotalLine', () => {
  it('shows expenses and income per currency, never added together', () => {
    expect(
      dayTotalLine([
        { day: 'd', currency: 'EUR', expenses: 61.2, income: 2400 },
        { day: 'd', currency: 'UAH', expenses: 120, income: 0 },
      ])
    ).toBe('−€61.20 · +€2,400.00 · −UAH 120.00');
    expect(dayTotalLine([])).toBe('');
  });
});

describe('groupByDay', () => {
  const row = (id: string, date: string) => ({ id, date });

  it("groups rows by the phone's day, keeping their order and the day's totals", () => {
    const groups = groupByDay(
      [
        row('a', '2026-12-05T09:00:00.000Z'),
        row('b', '2026-12-04T23:30:00.000Z'), // 00:30 on the 5th in Berlin
        row('c', '2026-12-04T20:00:00.000Z'),
      ],
      [
        { day: '2026-12-05', currency: 'EUR', expenses: 3, income: 0 },
        { day: '2026-12-04', currency: 'EUR', expenses: 9, income: 0 },
      ],
      now,
      zone
    );
    expect(
      groups.map((g) => [g.day, g.label, g.rows.map((r) => r.id)])
    ).toEqual([
      ['2026-12-05', 'Today, Sat 5', ['a', 'b']],
      ['2026-12-04', 'Yesterday, Fri 4', ['c']],
    ]);
    expect(groups[1].total).toBe('−€9.00');
  });

  it('leaves the total empty for a day the server sent none for', () => {
    expect(
      groupByDay([row('a', '2026-12-05T09:00:00.000Z')], [], now, zone)[0].total
    ).toBe('');
  });
});

describe('entryDetail', () => {
  it('joins the category, account and author, skipping what is missing', () => {
    expect(
      entryDetail({
        category: 'Food & Groceries',
        account: { name: 'Joint card' },
        user: { name: 'Vlad Banykin', email: 'v@example.com' },
      })
    ).toBe('Food & Groceries · Joint card · Vlad');
    expect(entryDetail({ category: null, account: { name: 'Cash' } })).toBe(
      'Cash'
    );
  });
});

describe('filters in the URL', () => {
  it('reads valid params and drops junk', () => {
    expect(
      filtersFromParams({
        type: 'EXPENSE',
        category: 'Shopping',
        currency: 'USD',
        from: '2026-12-01T00:00:00.000Z',
        to: 'not a date',
        search: 'lidl',
      })
    ).toEqual({
      type: 'EXPENSE',
      category: 'Shopping',
      currency: 'USD',
      from: new Date('2026-12-01T00:00:00.000Z'),
      search: 'lidl',
    });
    expect(filtersFromParams({ type: 'LOAN', currency: '' })).toEqual({});
    // Trimmed as the search box trims, so the server's page is reused.
    expect(filtersFromParams({ search: ' lidl ' })).toEqual({ search: 'lidl' });
    expect(filtersFromParams({ search: '  ' })).toEqual({});
  });

  it('writes them back in the same shape', () => {
    const filters = {
      type: 'EXPENSE' as const,
      category: 'Shopping',
      currency: 'USD',
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-31T23:59:59.999Z'),
      search: 'lidl',
    };
    const query = filtersToQuery(filters);
    expect(
      filtersFromParams(Object.fromEntries(new URLSearchParams(query)))
    ).toEqual(filters);
    expect(filtersToQuery({})).toBe('');
  });

  it('tells a filtered list from the whole one', () => {
    expect(isFiltered({})).toBe(false);
    expect(isFiltered({ uncategorized: true })).toBe(true);
    expect(isFiltered({ from: new Date('2026-12-01T00:00:00.000Z') })).toBe(
      true
    );
  });

  it('writes "No category" as uncategorized=1 and reads it back', () => {
    const query = filtersToQuery({ type: 'EXPENSE', uncategorized: true });
    expect(new URLSearchParams(query).get('uncategorized')).toBe('1');
    expect(
      filtersFromParams(Object.fromEntries(new URLSearchParams(query)))
    ).toEqual({ type: 'EXPENSE', uncategorized: true });
  });

  it('drops a category next to uncategorized, as the server ignores it', () => {
    expect(
      filtersFromParams({ category: 'Shopping', uncategorized: '1' })
    ).toEqual({ uncategorized: true });
    expect(filtersFromParams({ uncategorized: 'yes' })).toEqual({});
  });
});

describe('chips', () => {
  it('lists each removable filter with its label', () => {
    expect(
      activeChips(
        {
          type: 'EXPENSE',
          category: 'Shopping',
          currency: 'USD',
          from: new Date('2026-11-30T23:00:00.000Z'),
          to: new Date('2026-12-31T22:59:59.999Z'),
          search: 'lidl',
        },
        zone
      )
    ).toEqual([
      { key: 'category', label: 'Shopping' },
      { key: 'dates', label: '1 Dec – 31 Dec' },
      { key: 'currency', label: 'USD only' },
      { key: 'search', label: '“lidl”' },
    ]);
    expect(
      activeChips({ from: new Date('2026-12-01T12:00:00.000Z') }, zone)
    ).toEqual([{ key: 'dates', label: 'From 1 Dec' }]);
    expect(
      activeChips({ to: new Date('2026-12-01T12:00:00.000Z') }, zone)
    ).toEqual([{ key: 'dates', label: 'Until 1 Dec' }]);
    expect(activeChips({ type: 'INCOME' }, zone)).toEqual([]);
  });

  it('removes one chip, both dates for the dates chip', () => {
    const filters = {
      category: 'Shopping',
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-02T00:00:00.000Z'),
    };
    expect(withoutChip(filters, 'dates')).toEqual({ category: 'Shopping' });
    expect(withoutChip(filters, 'category')).toEqual({
      from: filters.from,
      to: filters.to,
    });
  });

  it('picks a category with its type, keeping the type when it has one like it', () => {
    expect(pickCategory({}, 'Shopping')).toEqual({
      type: 'EXPENSE',
      category: 'Shopping',
    });
    // "Other" exists for both types.
    expect(pickCategory({ type: 'EXPENSE' }, 'Other')).toEqual({
      type: 'EXPENSE',
      category: 'Other',
    });
    expect(pickCategory({ search: 'x' }, 'Salary')).toEqual({
      search: 'x',
      type: 'INCOME',
      category: 'Salary',
    });
  });

  it("drops a category the new type doesn't have", () => {
    expect(
      pickType({ type: 'EXPENSE', category: 'Shopping' }, 'INCOME')
    ).toEqual({
      type: 'INCOME',
    });
    expect(pickType({ type: 'EXPENSE', category: 'Other' }, 'INCOME')).toEqual({
      type: 'INCOME',
      category: 'Other',
    });
    expect(pickType({ category: 'Shopping' }, undefined)).toEqual({
      category: 'Shopping',
    });
  });
});

describe('the "No category" filter', () => {
  it('shows one "No category" chip, which removes it', () => {
    expect(activeChips({ type: 'EXPENSE', uncategorized: true }, zone)).toEqual(
      [{ key: 'category', label: 'No category' }]
    );
    expect(
      withoutChip({ type: 'EXPENSE', uncategorized: true }, 'category')
    ).toEqual({ type: 'EXPENSE' });
  });

  it('replaces a category and keeps the type', () => {
    expect(
      pickNoCategory({ type: 'INCOME', category: 'Salary', search: 'x' })
    ).toEqual({ type: 'INCOME', search: 'x', uncategorized: true });
  });

  it('gives way to a picked category, and stays across a type change', () => {
    expect(pickCategory({ uncategorized: true }, 'Shopping')).toEqual({
      type: 'EXPENSE',
      category: 'Shopping',
    });
    expect(pickType({ uncategorized: true }, 'INCOME')).toEqual({
      type: 'INCOME',
      uncategorized: true,
    });
  });
});

describe('listTotalLine', () => {
  const totals = {
    count: 12,
    currencies: [
      { currency: 'EUR', expenses: 61.2, income: 2400, count: 10 },
      { currency: 'UAH', expenses: 120, income: 0, count: 2 },
    ],
  };

  it('counts the entries and sums each currency apart', () => {
    expect(listTotalLine(totals, 12, {})).toBe(
      '12 entries · −€61.20 · +€2,400.00 · −UAH 120.00'
    );
    expect(
      listTotalLine(
        {
          count: 1,
          currencies: [{ currency: 'EUR', expenses: 5, income: 0, count: 1 }],
        },
        1,
        {}
      )
    ).toBe('1 entry · −€5.00');
  });

  it('says so when the list shows transfers the sums leave out', () => {
    expect(listTotalLine(totals, 14, {})).toBe(
      '12 entries, transfers left out · −€61.20 · +€2,400.00 · −UAH 120.00'
    );
  });

  it('never claims transfers under a type or "No category", which hide them', () => {
    // A count read a moment after the sums (a partner's new entry) differs
    // without any transfer behind it.
    expect(listTotalLine(totals, 13, { type: 'EXPENSE' })).toBe(
      '12 entries · −€61.20 · +€2,400.00 · −UAH 120.00'
    );
    expect(listTotalLine(totals, 13, { uncategorized: true })).toBe(
      '12 entries · −€61.20 · +€2,400.00 · −UAH 120.00'
    );
  });
});

describe('mergeDayTotals', () => {
  it('counts a day that two pages both carry once', () => {
    const day = { day: '2026-12-05', currency: 'EUR', expenses: 9, income: 0 };
    expect(mergeDayTotals([{ days: [day] }, { days: [day] }])).toEqual([day]);
  });

  it('keeps each currency of a day and tolerates a page without days', () => {
    const eur = { day: 'd', currency: 'EUR', expenses: 1, income: 0 };
    const uah = { day: 'd', currency: 'UAH', expenses: 2, income: 0 };
    expect(mergeDayTotals([{ days: [eur, uah] }, {}])).toEqual([eur, uah]);
  });
});

describe('entryTitle', () => {
  it('falls back from the description to the category to a placeholder', () => {
    expect(entryTitle({ description: 'Lidl', category: 'Food' })).toBe('Lidl');
    expect(entryTitle({ description: '', category: 'Food' })).toBe('Food');
    expect(entryTitle({ description: null, category: null })).toBe(
      'No description'
    );
  });
});

describe('entryDetail on the account page', () => {
  it('leaves the account out', () => {
    expect(
      entryDetail(
        {
          category: 'Food',
          account: { name: 'Card' },
          user: { name: 'Vlad B', email: 'v@x' },
        },
        { account: false }
      )
    ).toBe('Food · Vlad');
  });
});

describe('nextListPage', () => {
  // The server's page count, not a full last page: an account with exactly
  // 20 entries must not offer "Show more" for an empty page.
  it('asks for the next page only while the server has one', () => {
    expect(nextListPage({ page: 1, pages: 2 })).toBe(2);
    expect(nextListPage({ page: 2, pages: 2 })).toBeUndefined();
    expect(nextListPage({ page: 1, pages: 1 })).toBeUndefined();
  });
});

describe('a transfer side in a list', () => {
  const side = (
    direction: 'out' | 'in',
    otherAccountName: string | null,
    extra: { description?: string | null; category?: string | null } = {}
  ) => ({
    description: extra.description ?? null,
    category: extra.category ?? null,
    account: { name: 'Bank' },
    user: { name: 'Vlad B', email: 'v@x' },
    transfer: { id: 'tr1', direction, otherAccountName },
  });

  it('is titled by the other account, whatever its note', () => {
    expect(entryTitle(side('out', 'Savings', { description: 'Top-up' }))).toBe(
      'To Savings'
    );
    expect(entryTitle(side('in', 'Bank'))).toBe('From Bank');
    expect(entryTitle(side('in', null))).toBe('From a deleted account');
    expect(entryTitle(side('out', null))).toBe('To a deleted account');
  });

  it('puts the note in the detail line and never a category', () => {
    expect(entryDetail(side('out', 'Savings', { description: 'Top-up' }))).toBe(
      'Top-up · Bank · Vlad'
    );
    // A side carrying a category (a hand-edited row) still leaves it out.
    expect(
      entryDetail(side('out', 'Savings', { category: 'Food' }), {
        account: false,
      })
    ).toBe('Vlad');
  });

  it('keeps an ordinary entry as before', () => {
    expect(
      entryTitle({ description: 'Lidl', category: 'Food', transfer: null })
    ).toBe('Lidl');
  });
});
