import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';

const D = (value: number) => new Prisma.Decimal(value);

const {
  transactionGroupBy,
  transactionFindMany,
  transactionCount,
  accountFindMany,
  accountGroupBy,
} = vi.hoisted(() => ({
  transactionGroupBy: vi.fn(),
  transactionFindMany: vi.fn(),
  transactionCount: vi.fn(),
  accountFindMany: vi.fn(),
  accountGroupBy: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    transaction: {
      groupBy: transactionGroupBy,
      findMany: transactionFindMany,
      count: transactionCount,
    },
    financialAccount: { findMany: accountFindMany, groupBy: accountGroupBy },
  },
}));

import {
  getAccountTransactions,
  getAllTransactions,
  getBalanceTotals,
  getCategoryTotals,
  getTransactionTotals,
} from '@/lib/queries/transactions';

const from = new Date('2026-12-01T00:00:00.000Z');
const to = new Date('2026-12-31T23:59:59.000Z');

beforeEach(() => {
  transactionGroupBy.mockReset();
  accountFindMany.mockReset();
  accountGroupBy.mockReset();
});

describe('getTransactionTotals', () => {
  it('aggregates the whole period in the database, with no page size', async () => {
    // 25 expenses and 1 income: more than the list endpoint's 20-row page
    transactionGroupBy.mockResolvedValue([
      {
        accountId: 'a1',
        type: TransactionType.EXPENSE,
        _sum: { amount: D(250) },
        _count: { _all: 25 },
      },
      {
        accountId: 'a1',
        type: TransactionType.INCOME,
        _sum: { amount: D(1000) },
        _count: { _all: 1 },
      },
    ]);
    accountFindMany.mockResolvedValue([{ id: 'a1', currency: 'EUR' }]);

    const totals = await getTransactionTotals({
      householdId: 'household-1',
      from,
      to,
    });

    expect(totals).toEqual({
      count: 26,
      currencies: [{ currency: 'EUR', income: 1000, expenses: 250, count: 26 }],
    });
    const args = transactionGroupBy.mock.calls[0][0];
    expect(args.where).toEqual({
      account: { householdId: 'household-1' },
      date: { gte: from, lte: to },
      transferOut: { is: null },
      transferIn: { is: null },
    });
    expect(args).not.toHaveProperty('take');
    expect(accountFindMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1', id: { in: ['a1'] } },
      select: { id: true, currency: true },
    });
  });

  it('skips the account lookup for an empty period', async () => {
    transactionGroupBy.mockResolvedValue([]);

    expect(
      await getTransactionTotals({ householdId: 'household-1', from, to })
    ).toEqual({
      count: 0,
      currencies: [],
    });
    expect(accountFindMany).not.toHaveBeenCalled();
  });
});

describe('getBalanceTotals', () => {
  it('sums every account of the household per currency', async () => {
    accountGroupBy.mockResolvedValue([
      { currency: 'EUR', _sum: { balance: D(1500) }, _count: { _all: 5 } },
      { currency: 'USD', _sum: { balance: D(20) }, _count: { _all: 1 } },
    ]);

    expect(await getBalanceTotals('household-1')).toEqual([
      { currency: 'EUR', balance: 1500, count: 5 },
      { currency: 'USD', balance: 20, count: 1 },
    ]);
    const args = accountGroupBy.mock.calls[0][0];
    expect(args.where).toEqual({ householdId: 'household-1' });
    expect(args).not.toHaveProperty('take');
  });
});

describe('transaction lists', () => {
  const row = {
    id: 't1',
    amount: new Prisma.Decimal('12.30'),
    date: new Date('2026-12-01T10:00:00.000Z'),
    account: { id: 'a1', name: 'Cash', currency: 'EUR', type: 'CASH' },
  };

  beforeEach(() => {
    transactionFindMany.mockReset().mockResolvedValue([row]);
    transactionCount.mockReset().mockResolvedValue(1);
  });

  it('getAllTransactions returns amounts as numbers', async () => {
    const result = await getAllTransactions({ householdId: 'household-1' });
    expect(result.data[0].amount).toBe(12.3);
    expect(transactionFindMany.mock.calls[0][0].where).toEqual({
      account: { householdId: 'household-1' },
    });
    expect(transactionFindMany.mock.calls[0][0].include.user).toEqual({
      select: { name: true, email: true },
    });
    expect(result.data[0].date).toBe(row.date);
  });

  it('getAccountTransactions returns amounts as numbers', async () => {
    const result = await getAccountTransactions({
      householdId: 'household-1',
      accountId: 'a1',
    });
    expect(result.data[0].amount).toBe(12.3);
    expect(transactionFindMany.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'household-1' },
    });
  });

  it("getAccountTransactions names each side's transfer", async () => {
    transactionFindMany.mockResolvedValue([
      {
        ...row,
        transferOut: null,
        transferIn: { id: 'tr1', outSide: { account: { name: 'Card' } } },
      },
    ]);
    const result = await getAccountTransactions({
      householdId: 'household-1',
      accountId: 'a1',
    });
    const include = transactionFindMany.mock.calls[0][0].include;
    expect(include.transferOut.select.inSide).toBeDefined();
    expect(include.transferIn.select.outSide).toBeDefined();
    expect(result.data[0].transfer).toEqual({
      id: 'tr1',
      direction: 'in',
      otherAccountName: 'Card',
    });
    expect(result.data[0]).not.toHaveProperty('transferIn');
  });
});

describe('getCategoryTotals', () => {
  it("groups the household's month by account, type and category in the database", async () => {
    transactionGroupBy.mockResolvedValue([
      {
        accountId: 'a1',
        type: TransactionType.EXPENSE,
        category: 'Shopping',
        _sum: { amount: D(30) },
        _count: { _all: 2 },
      },
    ]);
    accountFindMany.mockResolvedValue([{ id: 'a1', currency: 'EUR' }]);

    const result = await getCategoryTotals({
      householdId: 'household-1',
      from,
      to,
    });

    const args = transactionGroupBy.mock.calls[0][0];
    expect(args.by).toEqual(['accountId', 'type', 'category']);
    // The transaction list's where for the same dates, so the sums match.
    expect(args.where).toEqual({
      account: { householdId: 'household-1' },
      date: { gte: from, lte: to },
      transferOut: { is: null },
      transferIn: { is: null },
    });
    expect(args).not.toHaveProperty('take');
    expect(accountFindMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1', id: { in: ['a1'] } },
      select: { id: true, currency: true },
    });
    expect(result[0].expenses.total).toBe(30);
  });

  it("filters like the transaction list a category's link opens", async () => {
    transactionGroupBy.mockResolvedValue([]);
    transactionFindMany.mockReset().mockResolvedValue([]);
    transactionCount.mockReset().mockResolvedValue(0);

    await getCategoryTotals({ householdId: 'household-1', from, to });
    await getAllTransactions({
      householdId: 'household-1',
      type: TransactionType.EXPENSE,
      category: 'Shopping',
      currency: 'USD',
      from,
      to,
    });

    // The list's where is the report's plus the link's type, category and
    // currency (the report sums per currency through each account's), so a
    // category's total equals the sum of that list.
    const report = transactionGroupBy.mock.calls[0][0].where;
    expect(transactionFindMany.mock.calls[0][0].where).toEqual({
      ...report,
      account: { ...report.account, currency: 'USD' },
      type: TransactionType.EXPENSE,
      category: 'Shopping',
    });
  });
});

describe('getCategoryTotals and the "No category" list', () => {
  it('filters like the list the "No category" row opens', async () => {
    transactionGroupBy.mockResolvedValue([]);
    transactionFindMany.mockReset().mockResolvedValue([]);
    transactionCount.mockReset().mockResolvedValue(0);

    await getCategoryTotals({ householdId: 'household-1', from, to });
    await getAllTransactions({
      householdId: 'household-1',
      type: TransactionType.INCOME,
      uncategorized: true,
      currency: 'EUR',
      from,
      to,
    });

    // The report folds null and '' into "No category".
    const report = transactionGroupBy.mock.calls[0][0].where;
    expect(transactionFindMany.mock.calls[0][0].where).toEqual({
      ...report,
      account: { ...report.account, currency: 'EUR' },
      type: TransactionType.INCOME,
      OR: [{ category: null }, { category: '' }],
    });
  });
});

describe('getAllTransactions with totals', () => {
  const group = (type: TransactionType, amount: number, n: number) => ({
    accountId: 'a1',
    type,
    _sum: { amount: D(amount) },
    _count: { _all: n },
  });

  beforeEach(() => {
    transactionFindMany.mockReset().mockResolvedValue([]);
    transactionCount.mockReset().mockResolvedValue(30);
  });

  it('sums the whole filtered list on page 1, transfer sides left out household-wide', async () => {
    transactionGroupBy.mockResolvedValue([
      group(TransactionType.EXPENSE, 250, 25),
      group(TransactionType.INCOME, 1000, 1),
    ]);
    accountFindMany.mockResolvedValue([{ id: 'a1', currency: 'EUR' }]);

    const result = await getAllTransactions({
      householdId: 'household-1',
      search: 'lidl',
      withTotals: true,
    });

    expect(result.totals).toEqual({
      count: 26,
      currencies: [{ currency: 'EUR', income: 1000, expenses: 250, count: 26 }],
    });
    const listWhere = transactionFindMany.mock.calls[0][0].where;
    const args = transactionGroupBy.mock.calls[0][0];
    expect(args.by).toEqual(['accountId', 'type']);
    expect(args.where).toEqual({
      AND: [listWhere, { transferOut: { is: null }, transferIn: { is: null } }],
    });
    expect(args).not.toHaveProperty('take');
    expect(accountFindMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1', id: { in: ['a1'] } },
      select: { id: true, currency: true },
    });
  });

  it("sums under the list's own where when a type already leaves sides out", async () => {
    transactionGroupBy.mockResolvedValue([]);

    const result = await getAllTransactions({
      householdId: 'household-1',
      type: TransactionType.EXPENSE,
      withTotals: true,
    });

    expect(transactionGroupBy.mock.calls[0][0].where).toEqual(
      transactionFindMany.mock.calls[0][0].where
    );
    expect(result.totals).toEqual({ count: 0, currencies: [] });
    expect(accountFindMany).not.toHaveBeenCalled();
  });

  it('reads no totals after page 1 or unasked', async () => {
    const later = await getAllTransactions({
      householdId: 'household-1',
      page: 2,
      withTotals: true,
    });
    const unasked = await getAllTransactions({ householdId: 'household-1' });

    expect(later).not.toHaveProperty('totals');
    expect(unasked).not.toHaveProperty('totals');
    expect(transactionGroupBy).not.toHaveBeenCalled();
  });
});
