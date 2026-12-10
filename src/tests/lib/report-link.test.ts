import { TransactionType } from '@/generated/prisma';
import { reportListHref } from '@/lib/report-link';
import { transactionQuerySchema } from '@/lib/validators/transaction.query.validator';
import { describe, expect, it } from 'vitest';

describe('reportListHref', () => {
  const from = new Date('2026-12-01T00:00:00.000Z');
  const to = new Date('2026-12-31T23:59:59.999Z');

  it('opens the list of one currency, which the list API accepts', () => {
    const href = reportListHref({
      from,
      to,
      type: TransactionType.EXPENSE,
      category: 'Shopping',
      currency: 'USD',
    });

    const url = new URL(href, 'http://localhost');
    expect(url.pathname).toBe('/transactions');
    expect(
      transactionQuerySchema.parse(Object.fromEntries(url.searchParams))
    ).toEqual({
      type: TransactionType.EXPENSE,
      category: 'Shopping',
      currency: 'USD',
      from,
      to,
    });
  });

  it('keeps a currency stored in another form, so the list still filters', () => {
    const href = reportListHref({
      from,
      to,
      type: TransactionType.EXPENSE,
      category: 'Shopping',
      currency: 'eur',
    });

    const url = new URL(href, 'http://localhost');
    expect(
      transactionQuerySchema.parse(Object.fromEntries(url.searchParams))
        .currency
    ).toBe('eur');
  });

  it('opens the "No category" list for a row without a category', () => {
    const href = reportListHref({
      from,
      to,
      type: TransactionType.INCOME,
      category: null,
      currency: 'EUR',
    });

    const url = new URL(href, 'http://localhost');
    expect(url.searchParams.has('category')).toBe(false);
    expect(
      transactionQuerySchema.parse(Object.fromEntries(url.searchParams))
    ).toEqual({
      type: TransactionType.INCOME,
      uncategorized: true,
      currency: 'EUR',
      from,
      to,
    });
  });

  it('gives the same category in two currencies two different lists', () => {
    const link = (currency: string) =>
      reportListHref({
        from,
        to,
        type: TransactionType.EXPENSE,
        category: 'Shopping',
        currency,
      });

    expect(link('EUR')).not.toBe(link('USD'));
  });
});
