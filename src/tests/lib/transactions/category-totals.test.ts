import { describe, expect, it } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';
import {
  sumCategoryGroupsByCurrency,
  TransactionCategoryGroup,
} from '@/lib/transactions/totals';

const { EXPENSE, INCOME } = TransactionType;

const group = (
  accountId: string,
  type: TransactionType,
  category: string | null,
  amount: string,
  count = 1
): TransactionCategoryGroup => ({
  accountId,
  type,
  category,
  _sum: { amount: new Prisma.Decimal(amount) },
  _count: { _all: count },
});

const currencies = new Map([
  ['eur-1', 'EUR'],
  ['eur-2', 'EUR'],
  ['usd-1', 'USD'],
]);

describe('sumCategoryGroupsByCurrency', () => {
  it('adds a category across accounts of one currency, exactly to the cent', () => {
    const [eur] = sumCategoryGroupsByCurrency(
      [
        group('eur-1', EXPENSE, 'Shopping', '0.10', 1),
        group('eur-2', EXPENSE, 'Shopping', '0.20', 2),
        group('eur-1', EXPENSE, 'Transportation', '12.30'),
      ],
      currencies
    );

    expect(eur.currency).toBe('EUR');
    // 0.1 + 0.2 in floating point is 0.30000000000000004.
    expect(eur.expenses.categories).toEqual([
      { category: 'Transportation', total: 12.3, count: 1 },
      { category: 'Shopping', total: 0.3, count: 3 },
    ]);
    expect(eur.expenses.total).toBe(12.6);
    expect(eur.income).toEqual({ total: 0, categories: [] });
  });

  it('keeps two currencies apart, never one summed figure', () => {
    const result = sumCategoryGroupsByCurrency(
      [
        group('eur-1', EXPENSE, 'Shopping', '10'),
        group('usd-1', EXPENSE, 'Shopping', '20'),
        group('usd-1', INCOME, 'Salary', '100'),
      ],
      currencies
    );

    expect(result.map((r) => r.currency)).toEqual(['USD', 'EUR']);
    expect(result[0].expenses.total).toBe(20);
    expect(result[0].income.total).toBe(100);
    expect(result[1].expenses.total).toBe(10);
    expect(result[0].net).toBe(80);
    expect(result[1].net).toBe(-10);
  });

  it('computes the net in Decimal, exact to the cent', () => {
    const [eur] = sumCategoryGroupsByCurrency(
      [
        group('eur-1', INCOME, 'Salary', '0.30'),
        group('eur-1', EXPENSE, 'Shopping', '0.10'),
        group('eur-2', EXPENSE, 'Shopping', '0.20'),
      ],
      currencies
    );
    expect(eur.net).toBe(0);
  });

  it('collects transactions without a category as one "none" row', () => {
    const [eur] = sumCategoryGroupsByCurrency(
      [group('eur-1', EXPENSE, null, '5'), group('eur-2', EXPENSE, '', '2')],
      currencies
    );

    expect(eur.expenses.categories).toEqual([
      { category: null, total: 7, count: 2 },
    ]);
  });

  it("skips groups whose account isn't the household's", () => {
    expect(
      sumCategoryGroupsByCurrency(
        [group('elsewhere', EXPENSE, 'Shopping', '5')],
        currencies
      )
    ).toEqual([]);
  });
});
