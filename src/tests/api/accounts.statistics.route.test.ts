import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma';

const { getAuthSession, findFirst, groupBy, findMany } = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  findFirst: vi.fn(),
  groupBy: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/db', () => ({
  db: {
    financialAccount: { findFirst },
    transaction: { groupBy, findMany },
  },
}));

import { GET } from '@/app/api/accounts/[id]/statistics/route';

const D = (value: string) => new Prisma.Decimal(value);
const now = new Date('2026-12-10T12:00:00');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  findFirst.mockResolvedValue({
    id: 'acc-1',
    balance: D('130.30'),
    openingBalance: D('100.10'),
    currency: 'EUR',
    lastActivity: new Date('2026-12-09T10:00:00'),
  });
  groupBy
    // this month, by type
    .mockResolvedValueOnce([
      { type: 'INCOME', _sum: { amount: D('50.20') }, _count: { _all: 2 } },
      { type: 'EXPENSE', _sum: { amount: D('20.10') }, _count: { _all: 1 } },
    ])
    // last month
    .mockResolvedValueOnce([
      { type: 'INCOME', _sum: { amount: D('0.10') } },
      { type: 'EXPENSE', _sum: { amount: null } },
    ])
    // before the last 7 days
    .mockResolvedValueOnce([{ type: 'INCOME', _sum: { amount: D('0.20') } }]);
  findMany.mockResolvedValue([
    {
      date: new Date('2026-12-09T09:00:00'),
      type: 'INCOME',
      amount: D('50.20'),
    },
    {
      date: new Date('2026-12-09T10:00:00'),
      type: 'EXPENSE',
      amount: D('20.10'),
    },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('GET /api/accounts/[id]/statistics', () => {
  it('adds money in Decimal and answers with numbers', async () => {
    const response = await GET(new Request('http://localhost') as never, {
      params: Promise.resolve({ id: 'acc-1' }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.monthlyIncome).toBe(50.2);
    expect(body.monthlyExpenses).toBe(20.1);
    expect(body.netChange).toBe(30.1);
    expect(body.averageTransaction).toBe(23.43);
    // opening 100.10 + earlier income 0.20, then +50.20 −20.10 on the 9th
    const balances = body.balanceHistory.map(
      (point: { balance: number }) => point.balance
    );
    expect(balances).toEqual([100.3, 100.3, 100.3, 100.3, 100.3, 130.4, 130.4]);
  });
});
