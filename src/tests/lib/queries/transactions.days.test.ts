import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';

const { findMany, count } = vi.hoisted(() => ({
  findMany: vi.fn(),
  count: vi.fn(),
}));

vi.mock('@/lib/db', () => ({ db: { transaction: { findMany, count } } }));

import {
  getAllTransactions,
  transactionListWhere,
} from '@/lib/queries/transactions';

const D = (value: string) => new Prisma.Decimal(value);
const account = { id: 'a1', name: 'Card', currency: 'EUR', type: 'BANK' };
const listed = (id: string, date: string, amount = '1.00') => ({
  id,
  amount: D(amount),
  type: TransactionType.EXPENSE,
  date: new Date(date),
  account,
});
const dayRow = (
  date: string,
  amount: string,
  type: TransactionType = TransactionType.EXPENSE,
  currency = 'EUR'
) => ({ amount: D(amount), type, date: new Date(date), account: { currency } });

beforeEach(() => {
  vi.clearAllMocks();
  count.mockResolvedValue(10);
});

describe('transactionListWhere', () => {
  it("is the household's rows through their account, with every filter", () => {
    const from = new Date('2026-12-01T00:00:00.000Z');
    const to = new Date('2026-12-31T23:59:59.999Z');
    expect(
      transactionListWhere({
        householdId: 'h1',
        type: TransactionType.EXPENSE,
        category: 'Shopping',
        currency: 'USD',
        search: 'lidl',
        from,
        to,
      })
    ).toEqual({
      account: { householdId: 'h1', currency: 'USD' },
      type: TransactionType.EXPENSE,
      category: 'Shopping',
      description: { contains: 'lidl', mode: 'insensitive' },
      date: { gte: from, lte: to },
    });
    expect(transactionListWhere({ householdId: 'h1' })).toEqual({
      account: { householdId: 'h1' },
    });
  });

  it('narrows to one account and keeps the household check', () => {
    expect(
      transactionListWhere({ householdId: 'h1', accountId: 'a1' })
    ).toEqual({ accountId: 'a1', account: { householdId: 'h1' } });
  });
});

describe('getAllTransactions for one account', () => {
  it("reads the account's page and its day totals under the same where", async () => {
    findMany
      .mockResolvedValueOnce([listed('t1', '2026-12-05T09:00:00.000Z')])
      .mockResolvedValueOnce([]);

    await getAllTransactions({
      householdId: 'h1',
      accountId: 'a1',
      timeZone: 'Europe/Berlin',
    });

    const where = { accountId: 'a1', account: { householdId: 'h1' } };
    expect(findMany.mock.calls[0][0].where).toEqual(where);
    expect(count.mock.calls[0][0].where).toEqual(where);
    expect(findMany.mock.calls[1][0].where.AND[0]).toEqual(where);
  });
});

describe('getAllTransactions with a time zone', () => {
  it("adds each listed day's whole total, read with the list's filters", async () => {
    // Page 1 ends inside 4 December (Berlin); the day's other entry is on page 2.
    findMany
      .mockResolvedValueOnce([
        listed('t1', '2026-12-05T09:00:00.000Z'),
        listed('t2', '2026-12-04T20:00:00.000Z'),
      ])
      .mockResolvedValueOnce([
        dayRow('2026-12-05T09:00:00.000Z', '42.30'),
        dayRow('2026-12-04T20:00:00.000Z', '18.90'),
        dayRow('2026-12-04T06:00:00.000Z', '0.10'),
        dayRow('2026-12-04T07:00:00.000Z', '2400.00', TransactionType.INCOME),
        dayRow(
          '2026-12-04T08:00:00.000Z',
          '5.00',
          TransactionType.EXPENSE,
          'UAH'
        ),
      ]);

    const result = await getAllTransactions({
      householdId: 'h1',
      category: 'Shopping',
      limit: 2,
      timeZone: 'Europe/Berlin',
    });

    expect(result.days).toEqual([
      { day: '2026-12-05', currency: 'EUR', expenses: 42.3, income: 0 },
      { day: '2026-12-04', currency: 'EUR', expenses: 19, income: 2400 },
      { day: '2026-12-04', currency: 'UAH', expenses: 5, income: 0 },
    ]);
    const read = findMany.mock.calls[1][0];
    expect(read.where).toEqual({
      AND: [
        { account: { householdId: 'h1' }, category: 'Shopping' },
        {
          date: {
            // 4 December 00:00 to 5 December 23:59:59.999 in Berlin
            gte: new Date('2026-12-03T23:00:00.000Z'),
            lte: new Date('2026-12-05T22:59:59.999Z'),
          },
        },
      ],
    });
    expect(read).not.toHaveProperty('take');
  });

  it('puts an entry at 00:30 in Berlin on the Berlin day', async () => {
    findMany
      .mockResolvedValueOnce([listed('t1', '2026-11-30T23:30:00.000Z')])
      .mockResolvedValueOnce([dayRow('2026-11-30T23:30:00.000Z', '3.00')]);

    const result = await getAllTransactions({
      householdId: 'h1',
      timeZone: 'Europe/Berlin',
    });

    expect(result.days).toEqual([
      { day: '2026-12-01', currency: 'EUR', expenses: 3, income: 0 },
    ]);
  });

  it('reads no totals for an empty page or without a zone', async () => {
    findMany.mockResolvedValueOnce([]);
    expect(
      (await getAllTransactions({ householdId: 'h1', timeZone: 'UTC' })).days
    ).toEqual([]);

    findMany.mockResolvedValueOnce([listed('t1', '2026-12-05T09:00:00.000Z')]);
    expect(
      await getAllTransactions({ householdId: 'h1', limit: 3 })
    ).not.toHaveProperty('days');
    expect(findMany).toHaveBeenCalledTimes(2);
  });

  it('orders by date, then id, so a page edge between equal times is stable', async () => {
    findMany.mockResolvedValueOnce([]);
    await getAllTransactions({ householdId: 'h1' });
    expect(findMany.mock.calls[0][0].orderBy).toEqual([
      { date: 'desc' },
      { id: 'desc' },
    ]);
  });
});
