import { describe, expect, it } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';
import {
  sumTransactionGroupsByCurrency,
  toCurrencyBalances,
  TransactionGroup,
} from '@/lib/transactions/totals';

const group = (
  accountId: string,
  type: TransactionType,
  amount: number | null,
  count: number
): TransactionGroup => ({
  accountId,
  type,
  _sum: { amount: amount === null ? null : new Prisma.Decimal(amount) },
  _count: { _all: count },
});

const currencies = new Map([
  ['eur-1', 'EUR'],
  ['eur-2', 'EUR'],
  ['usd-1', 'USD'],
]);

describe('sumTransactionGroupsByCurrency', () => {
  it('adds Decimal sums exactly and returns numbers', () => {
    const totals = sumTransactionGroupsByCurrency(
      [
        group('eur-1', TransactionType.INCOME, 0.1, 1),
        group('eur-2', TransactionType.INCOME, 0.2, 1),
      ],
      currencies
    );
    expect(totals.currencies[0].income).toBe(0.3);
  });

  it('sums income and expenses per currency across accounts', () => {
    expect(
      sumTransactionGroupsByCurrency(
        [
          group('eur-1', TransactionType.INCOME, 2000, 1),
          group('eur-1', TransactionType.EXPENSE, 120.5, 14),
          group('eur-2', TransactionType.EXPENSE, 79.5, 12),
          group('usd-1', TransactionType.EXPENSE, 40, 2),
        ],
        currencies
      )
    ).toEqual({
      count: 29,
      currencies: [
        { currency: 'EUR', income: 2000, expenses: 200, count: 27 },
        { currency: 'USD', income: 0, expenses: 40, count: 2 },
      ],
    });
  });

  it('never adds amounts in different currencies together', () => {
    const { currencies: result } = sumTransactionGroupsByCurrency(
      [
        group('eur-1', TransactionType.EXPENSE, 10, 1),
        group('usd-1', TransactionType.EXPENSE, 10, 1),
      ],
      currencies
    );
    expect(result.map((entry) => entry.expenses)).toEqual([10, 10]);
  });

  it('puts the most used currency first, then by name', () => {
    const { currencies: result } = sumTransactionGroupsByCurrency(
      [
        group('eur-1', TransactionType.EXPENSE, 1, 1),
        group('usd-1', TransactionType.EXPENSE, 1, 3),
      ],
      currencies
    );
    expect(result.map((entry) => entry.currency)).toEqual(['USD', 'EUR']);

    const { currencies: tied } = sumTransactionGroupsByCurrency(
      [
        group('usd-1', TransactionType.EXPENSE, 1, 1),
        group('eur-1', TransactionType.EXPENSE, 1, 1),
      ],
      currencies
    );
    expect(tied.map((entry) => entry.currency)).toEqual(['EUR', 'USD']);
  });

  it('rounds sums to cents', () => {
    const { currencies: result } = sumTransactionGroupsByCurrency(
      [
        group('eur-1', TransactionType.EXPENSE, 0.1, 1),
        group('eur-2', TransactionType.EXPENSE, 0.2, 1),
      ],
      currencies
    );
    expect(result[0].expenses).toBe(0.3);
  });

  it('treats a null sum as zero and skips unknown accounts', () => {
    expect(
      sumTransactionGroupsByCurrency(
        [
          group('eur-1', TransactionType.INCOME, null, 0),
          group('gone', TransactionType.EXPENSE, 50, 1),
        ],
        currencies
      )
    ).toEqual({
      count: 0,
      currencies: [{ currency: 'EUR', income: 0, expenses: 0, count: 0 }],
    });
  });

  it('returns no currencies for an empty period', () => {
    expect(sumTransactionGroupsByCurrency([], currencies)).toEqual({
      count: 0,
      currencies: [],
    });
  });
});

describe('toCurrencyBalances', () => {
  it('gives one balance per currency as a number, most accounts first', () => {
    expect(
      toCurrencyBalances([
        {
          currency: 'USD',
          _sum: { balance: new Prisma.Decimal('10') },
          _count: { _all: 1 },
        },
        {
          currency: 'EUR',
          _sum: { balance: new Prisma.Decimal('300.30') },
          _count: { _all: 4 },
        },
        { currency: 'PLN', _sum: { balance: null }, _count: { _all: 1 } },
      ])
    ).toEqual([
      { currency: 'EUR', balance: 300.3, count: 4 },
      { currency: 'PLN', balance: 0, count: 1 },
      { currency: 'USD', balance: 10, count: 1 },
    ]);
  });
});
