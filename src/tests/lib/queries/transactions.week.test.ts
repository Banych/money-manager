import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));

vi.mock('@/lib/db', () => ({ db: { transaction: { findMany } } }));

import { getWeekTotals, weekStripType } from '@/lib/queries/transactions';

const row = (
  date: string,
  amount: string,
  category: string | null = 'Food & Groceries',
  currency = 'EUR'
) => ({
  amount: new Prisma.Decimal(amount),
  category,
  date: new Date(date),
  account: { currency },
});

beforeEach(() => {
  vi.clearAllMocks();
  findMany.mockResolvedValue([]);
});

describe('getWeekTotals', () => {
  it("reads the week's expenses in the zone under the list's filters", async () => {
    await getWeekTotals({
      householdId: 'h1',
      category: 'Food & Groceries',
      currency: 'EUR',
      search: 'lidl',
      week: '2026-11-30',
      timeZone: 'Europe/Berlin',
    });

    expect(findMany).toHaveBeenCalledWith({
      where: {
        AND: [
          {
            account: { householdId: 'h1', currency: 'EUR' },
            type: TransactionType.EXPENSE,
            category: 'Food & Groceries',
            description: { contains: 'lidl', mode: 'insensitive' },
            // Through the list's where: the strip's type is always set.
            transferOut: { is: null },
            transferIn: { is: null },
          },
          {
            date: {
              gte: new Date('2026-11-29T23:00:00.000Z'),
              lte: new Date('2026-12-06T22:59:59.999Z'),
            },
          },
        ],
      },
      select: {
        amount: true,
        category: true,
        date: true,
        account: { select: { currency: true } },
      },
    });
  });

  it('narrows to entries with no category under "No category"', async () => {
    await getWeekTotals({
      householdId: 'h1',
      uncategorized: true,
      week: '2026-11-30',
      timeZone: 'UTC',
    });
    const where = findMany.mock.calls[0][0].where;
    expect(where.AND[0].OR).toEqual([{ category: null }, { category: '' }]);
    expect(where.AND[0]).not.toHaveProperty('category');
  });

  it('keeps date filters, ANDed with the week', async () => {
    const from = new Date('2026-12-03T00:00:00.000Z');
    await getWeekTotals({
      householdId: 'h1',
      from,
      week: '2026-11-30',
      timeZone: 'UTC',
    });
    const where = findMany.mock.calls[0][0].where;
    expect(where.AND[0].date).toEqual({ gte: from });
    expect(where.AND[1].date.gte).toEqual(new Date('2026-11-30T00:00:00.000Z'));
  });

  it('counts income under the Income filter', async () => {
    const result = await getWeekTotals({
      householdId: 'h1',
      type: TransactionType.INCOME,
      week: '2026-11-30',
      timeZone: 'UTC',
    });
    expect(findMany.mock.calls[0][0].where.AND[0].type).toBe(
      TransactionType.INCOME
    );
    expect(result.type).toBe(TransactionType.INCOME);
  });

  it("counts an income-only category's income without a type filter", () => {
    expect(weekStripType({ category: 'Salary' })).toBe(TransactionType.INCOME);
    expect(weekStripType({ category: 'Food & Groceries' })).toBe(
      TransactionType.EXPENSE
    );
    expect(weekStripType({})).toBe(TransactionType.EXPENSE);
    expect(
      weekStripType({ type: TransactionType.EXPENSE, category: 'Salary' })
    ).toBe(TransactionType.EXPENSE);
  });

  it('sums per local day, currency and category in Decimal', async () => {
    findMany.mockResolvedValue([
      // 00:30 on Tue 1 Dec in Berlin, still Monday in UTC.
      row('2026-11-30T23:30:00.000Z', '0.10'),
      row('2026-12-01T10:00:00.000Z', '0.20'),
      row('2026-12-01T11:00:00.000Z', '5.00', 'Transportation'),
      row('2026-12-01T12:00:00.000Z', '100.00', 'Food & Groceries', 'UAH'),
      row('2026-12-02T12:00:00.000Z', '3.00', null),
    ]);

    const result = await getWeekTotals({
      householdId: 'h1',
      week: '2026-11-30',
      timeZone: 'Europe/Berlin',
    });

    expect(result).toEqual({
      week: '2026-11-30',
      type: TransactionType.EXPENSE,
      days: [
        {
          day: '2026-12-01',
          currency: 'EUR',
          category: 'Food & Groceries',
          total: 0.3,
          count: 2,
        },
        {
          day: '2026-12-01',
          currency: 'EUR',
          category: 'Transportation',
          total: 5,
          count: 1,
        },
        {
          day: '2026-12-01',
          currency: 'UAH',
          category: 'Food & Groceries',
          total: 100,
          count: 1,
        },
        {
          day: '2026-12-02',
          currency: 'EUR',
          category: null,
          total: 3,
          count: 1,
        },
      ],
    });
  });
});
