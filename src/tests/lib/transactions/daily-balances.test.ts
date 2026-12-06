import { Prisma } from '@/generated/prisma';
import { dailyBalances } from '@/lib/transactions/daily-balances';
import { describe, expect, it } from 'vitest';

const d = (v: string | number) => new Prisma.Decimal(v);
const ends = [
  new Date('2026-12-04T23:59:59.999Z'),
  new Date('2026-12-05T23:59:59.999Z'),
  new Date('2026-12-06T23:59:59.999Z'),
];

describe('dailyBalances', () => {
  it('works each day back from the balance now', () => {
    const rows = [
      {
        date: new Date('2026-12-05T10:00:00Z'),
        type: 'EXPENSE' as const,
        amount: d('42.30'),
      },
      {
        date: new Date('2026-12-06T09:00:00Z'),
        type: 'INCOME' as const,
        amount: d('100'),
      },
    ];
    // Now 1057.70: before the income 957.70, before the expense 1000.00.
    expect(dailyBalances(d('1057.70'), rows, ends)).toEqual([
      1000, 957.7, 1057.7,
    ]);
  });

  it('takes a future-dated entry out of every day before it', () => {
    const rows = [
      {
        date: new Date('2026-12-09T10:00:00Z'),
        type: 'EXPENSE' as const,
        amount: d('10'),
      },
    ];
    expect(dailyBalances(d('90'), rows, ends)).toEqual([100, 100, 100]);
  });

  it('adds in Decimal, without float drift', () => {
    const rows = [
      {
        date: new Date('2026-12-06T01:00:00Z'),
        type: 'EXPENSE' as const,
        amount: d('0.1'),
      },
      {
        date: new Date('2026-12-06T02:00:00Z'),
        type: 'EXPENSE' as const,
        amount: d('0.2'),
      },
    ];
    expect(dailyBalances(d('0'), rows, ends)[1]).toBe(0.3);
  });
});
