import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: {
    financialAccount: { findMany: vi.fn(), findUnique: vi.fn() },
    transaction: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
  },
}));
vi.mock('@/lib/db', () => ({ db }));

import {
  getAccountEntryCount,
  getAccountForEdit,
  getAccountMonthTotals,
  getAccountOverview,
  getAccountsOverview,
} from '@/lib/queries/accounts';

const ends = [
  new Date('2026-12-05T23:59:59.999Z'),
  new Date('2026-12-06T23:59:59.999Z'),
];

beforeEach(() => {
  db.financialAccount.findMany.mockReset();
  db.financialAccount.findUnique.mockReset();
  db.transaction.findMany.mockReset();
  db.transaction.groupBy.mockReset();
  db.transaction.count.mockReset();
});

describe('getAccountsOverview', () => {
  it("reads only the household's accounts and entries, in two reads", async () => {
    db.financialAccount.findMany.mockResolvedValue([
      {
        id: 'a1',
        name: 'Joint card',
        type: 'BANK_ACCOUNT',
        currency: 'EUR',
        balance: new Prisma.Decimal('957.70'),
      },
      {
        id: 'a2',
        name: 'Savings',
        type: 'BANK_ACCOUNT',
        currency: 'EUR',
        balance: new Prisma.Decimal('500'),
      },
    ]);
    db.transaction.findMany.mockResolvedValue([
      {
        accountId: 'a1',
        date: new Date('2026-12-06T09:00:00Z'),
        type: 'EXPENSE',
        amount: new Prisma.Decimal('42.30'),
      },
    ]);

    db.transaction.groupBy.mockResolvedValue([
      { accountId: 'a1', _max: { date: new Date('2026-12-06T09:00:00Z') } },
    ]);

    const overview = await getAccountsOverview('h', ends);

    expect(db.financialAccount.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
    });
    expect(db.transaction.findMany.mock.calls[0][0].where).toEqual({
      account: { householdId: 'h' },
      date: { gt: ends[0] },
    });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toEqual({
      account: { householdId: 'h' },
      date: { lte: ends[1] },
    });
    expect(overview.map((a) => [a.id, a.balance, a.line, a.lastEntry])).toEqual(
      [
        ['a1', 957.7, [1000, 957.7], new Date('2026-12-06T09:00:00Z')],
        // No entries: no last entry, whatever the account's stored lastActivity.
        ['a2', 500, [500, 500], null],
      ]
    );
  });

  it('skips the entries read without accounts', async () => {
    db.financialAccount.findMany.mockResolvedValue([]);
    expect(await getAccountsOverview('h', ends)).toEqual([]);
    expect(db.transaction.findMany).not.toHaveBeenCalled();
    expect(db.transaction.groupBy).not.toHaveBeenCalled();
  });
});

describe('getAccountForEdit', () => {
  const row = (count: number) => ({
    id: 'a1',
    name: 'Joint card',
    type: 'BANK_ACCOUNT',
    currency: 'UAH',
    balance: new Prisma.Decimal('12.30'),
    openingBalance: new Prisma.Decimal('0'),
    _count: { Transaction: count },
  });

  it('reads the account for edit inside the household', async () => {
    db.financialAccount.findUnique.mockResolvedValue(row(0));
    await getAccountForEdit('a1', 'household-1');
    expect(db.financialAccount.findUnique.mock.calls[0][0].where).toEqual({
      id: 'a1',
      householdId: 'household-1',
    });
  });

  it('says whether the account has entries', async () => {
    db.financialAccount.findUnique.mockResolvedValue(row(3));
    expect((await getAccountForEdit('a1', 'household-1'))?.hasEntries).toBe(
      true
    );
    db.financialAccount.findUnique.mockResolvedValue(row(0));
    expect((await getAccountForEdit('a1', 'household-1'))?.hasEntries).toBe(
      false
    );
  });

  it('answers money as numbers and drops the count', async () => {
    db.financialAccount.findUnique.mockResolvedValue(row(1));
    const result = await getAccountForEdit('a1', 'household-1');
    expect(result?.account.balance).toBe(12.3);
    expect(result?.account).not.toHaveProperty('_count');
  });

  it('answers null for an account outside the household', async () => {
    db.financialAccount.findUnique.mockResolvedValue(null);
    expect(await getAccountForEdit('a1', 'household-1')).toBeNull();
  });
});

describe('getAccountOverview', () => {
  it('reads only that account of the household', async () => {
    db.financialAccount.findMany.mockResolvedValue([
      {
        id: 'a1',
        name: 'Joint card',
        type: 'BANK_ACCOUNT',
        currency: 'EUR',
        balance: new Prisma.Decimal('957.70'),
      },
    ]);
    db.transaction.findMany.mockResolvedValue([
      {
        accountId: 'a1',
        date: new Date('2026-12-06T09:00:00Z'),
        type: 'EXPENSE',
        amount: new Prisma.Decimal('42.30'),
      },
    ]);
    db.transaction.groupBy.mockResolvedValue([
      { accountId: 'a1', _max: { date: new Date('2026-12-06T09:00:00Z') } },
    ]);

    const overview = await getAccountOverview('h', 'a1', ends);

    expect(db.financialAccount.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      id: 'a1',
    });
    expect(db.transaction.findMany.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'h' },
      date: { gt: ends[0] },
    });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'h' },
      date: { lte: ends[1] },
    });
    expect(overview?.line).toEqual([1000, 957.7]);
    expect(overview?.balance).toBe(957.7);
  });

  it("is null for another household's or a missing account", async () => {
    db.financialAccount.findMany.mockResolvedValue([]);
    expect(await getAccountOverview('h', 'other', ends)).toBeNull();
    expect(db.transaction.findMany).not.toHaveBeenCalled();
  });
});

describe('getAccountMonthTotals', () => {
  const from = new Date('2026-11-30T23:00:00.000Z');
  const to = new Date('2026-12-31T22:59:59.999Z');

  it('sums money in and out in Decimal, for the household only', async () => {
    db.transaction.groupBy.mockResolvedValue([
      { type: 'INCOME', _sum: { amount: new Prisma.Decimal('0.10') } },
      { type: 'EXPENSE', _sum: { amount: new Prisma.Decimal('0.30') } },
    ]);
    expect(
      await getAccountMonthTotals({
        householdId: 'h',
        accountId: 'a1',
        from,
        to,
      })
    ).toEqual({ income: 0.1, expenses: 0.3 });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'h' },
      date: { gte: from, lte: to },
    });
  });

  it('is zero both ways with no entries', async () => {
    db.transaction.groupBy.mockResolvedValue([]);
    expect(
      await getAccountMonthTotals({
        householdId: 'h',
        accountId: 'a1',
        from,
        to,
      })
    ).toEqual({ income: 0, expenses: 0 });
  });
});

describe('getAccountEntryCount', () => {
  it("counts the account's entries inside the household only", async () => {
    db.transaction.count.mockResolvedValue(48);
    expect(await getAccountEntryCount('h', 'a1')).toBe(48);
    expect(db.transaction.count.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'h' },
    });
  });
});
