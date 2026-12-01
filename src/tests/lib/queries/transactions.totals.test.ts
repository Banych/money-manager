import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TransactionType } from '@/generated/prisma';

const { transactionGroupBy, accountFindMany, accountGroupBy } = vi.hoisted(
  () => ({
    transactionGroupBy: vi.fn(),
    accountFindMany: vi.fn(),
    accountGroupBy: vi.fn(),
  })
);

vi.mock('@/lib/db', () => ({
  db: {
    transaction: { groupBy: transactionGroupBy },
    financialAccount: { findMany: accountFindMany, groupBy: accountGroupBy },
  },
}));

import {
  getBalanceTotals,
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
        _sum: { amount: 250 },
        _count: { _all: 25 },
      },
      {
        accountId: 'a1',
        type: TransactionType.INCOME,
        _sum: { amount: 1000 },
        _count: { _all: 1 },
      },
    ]);
    accountFindMany.mockResolvedValue([{ id: 'a1', currency: 'EUR' }]);

    const totals = await getTransactionTotals({ userId: 'user-1', from, to });

    expect(totals).toEqual({
      count: 26,
      currencies: [{ currency: 'EUR', income: 1000, expenses: 250, count: 26 }],
    });
    const args = transactionGroupBy.mock.calls[0][0];
    expect(args.where).toEqual({
      userId: 'user-1',
      date: { gte: from, lte: to },
    });
    expect(args).not.toHaveProperty('take');
    expect(accountFindMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', id: { in: ['a1'] } },
      select: { id: true, currency: true },
    });
  });

  it('skips the account lookup for an empty period', async () => {
    transactionGroupBy.mockResolvedValue([]);

    expect(await getTransactionTotals({ userId: 'user-1', from, to })).toEqual({
      count: 0,
      currencies: [],
    });
    expect(accountFindMany).not.toHaveBeenCalled();
  });
});

describe('getBalanceTotals', () => {
  it('sums every account of the user per currency', async () => {
    accountGroupBy.mockResolvedValue([
      { currency: 'EUR', _sum: { balance: 1500 }, _count: { _all: 5 } },
      { currency: 'USD', _sum: { balance: 20 }, _count: { _all: 1 } },
    ]);

    expect(await getBalanceTotals('user-1')).toEqual([
      { currency: 'EUR', balance: 1500, count: 5 },
      { currency: 'USD', balance: 20, count: 1 },
    ]);
    const args = accountGroupBy.mock.calls[0][0];
    expect(args.where).toEqual({ userId: 'user-1' });
    expect(args).not.toHaveProperty('take');
  });
});
