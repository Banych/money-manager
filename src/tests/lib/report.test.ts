import {
  categoryChange,
  categoryRows,
  heroFooter,
  reportCurrencies,
  reportHref,
  trendColumnLabel,
  trendColumns,
} from '@/lib/report';
import type { CurrencyCategoryTotals } from '@/lib/transactions/totals';
import { describe, expect, it } from 'vitest';

const totals = (
  currency: string,
  expenses: [string | null, number, number][],
  income = 0
): CurrencyCategoryTotals => ({
  currency,
  net: income - expenses.reduce((s, [, t]) => s + t, 0),
  income: {
    total: income,
    categories: income ? [{ category: 'Salary', total: income, count: 1 }] : [],
  },
  expenses: {
    total: expenses.reduce((s, [, t]) => s + t, 0),
    categories: expenses.map(([category, total, count]) => ({
      category,
      total,
      count,
    })),
  },
});

describe('reportCurrencies', () => {
  it('puts the currency with most expense entries first, income-only last', () => {
    expect(
      reportCurrencies([
        totals('EUR', [['Food & Groceries', 338.04, 2]]),
        totals('UAH', [['Food & Groceries', 572.9, 5]]),
        totals('USD', [], 100),
      ])
    ).toEqual(['UAH', 'EUR', 'USD']);
  });
});

describe('categoryChange', () => {
  it('reads a rise, a fall, no change and a new category', () => {
    expect(categoryChange(112, 100)).toEqual({ label: '+12%', rise: true });
    expect(categoryChange(96, 100)).toEqual({ label: '−4%', rise: false });
    expect(categoryChange(100, 100)).toEqual({ label: '0%', rise: false });
    expect(categoryChange(50, undefined)).toEqual({ label: 'new', rise: true });
    expect(categoryChange(50, 0)).toEqual({ label: 'new', rise: true });
  });
});

describe('categoryRows', () => {
  it('sizes bars against the largest and compares with last time', () => {
    const rows = categoryRows(
      [
        { category: 'Food & Groceries', total: 578, count: 4 },
        { category: 'Shopping', total: 112, count: 1 },
        { category: null, total: 0, count: 1 },
      ],
      [{ category: 'Food & Groceries', total: 516, count: 3 }]
    );
    expect(rows).toEqual([
      {
        key: 'Food & Groceries',
        category: 'Food & Groceries',
        label: 'Food & Groceries',
        total: 578,
        color: '#FF8A5B',
        share: 100,
        change: { label: '+12%', rise: true },
      },
      {
        key: 'Shopping',
        category: 'Shopping',
        label: 'Shopping',
        total: 112,
        color: '#FF5C8A',
        share: 19.4,
        change: { label: 'new', rise: true },
      },
    ]);
  });

  it('labels entries without a category', () => {
    const [row] = categoryRows([{ category: null, total: 5, count: 1 }], []);
    expect(row).toMatchObject({ key: 'none', label: 'No category' });
  });
});

describe('heroFooter', () => {
  it('shows what is left, or by how much spending passed income', () => {
    expect(heroFooter(2400, 1115.5, 'EUR')).toEqual({
      income: 'Income €2,400.00',
      left: 'Left €1,115.50',
    });
    expect(heroFooter(100, 0, 'EUR').left).toBe('Left €0.00');
    expect(heroFooter(100, -61.2, 'EUR').left).toBe(
      'Spent €61.20 more than came in'
    );
  });

  it('says nothing on the right when no income came in that currency', () => {
    expect(heroFooter(0, -61.2, 'EUR')).toEqual({
      income: 'Income €0.00',
      left: null,
    });
    expect(heroFooter(0, 0, 'EUR').left).toBeNull();
  });
});

describe('trendColumns', () => {
  it('stacks each month against the tallest and marks the chosen one', () => {
    const columns = trendColumns(
      [
        {
          key: '2026-11',
          label: 'Nov',
          total: 200,
          categories: [
            { category: 'Food & Groceries', total: 150, count: 2 },
            { category: 'Transportation', total: 50, count: 1 },
          ],
        },
        { key: '2026-12', label: 'Dec', total: 0, categories: [] },
      ],
      '2026-12'
    );
    expect(columns[0]).toMatchObject({
      total: 200,
      height: 100,
      selected: false,
      segments: [
        { key: 'Food & Groceries', total: 150, percent: 75 },
        { key: 'Transportation', total: 50, percent: 25 },
      ],
    });
    expect(columns[1]).toMatchObject({
      total: 0,
      height: 0,
      selected: true,
      segments: [],
    });
  });
});

describe('trendColumnLabel', () => {
  it('reads the month, its total and each category', () => {
    const [nov, dec] = trendColumns(
      [
        {
          key: '2026-11',
          label: 'Nov',
          total: 200,
          categories: [
            { category: 'Food & Groceries', total: 150, count: 2 },
            { category: null, total: 50, count: 1 },
          ],
        },
        { key: '2026-12', label: 'Dec', total: 0, categories: [] },
      ],
      '2026-12'
    );
    expect(trendColumnLabel(nov, 'EUR')).toBe(
      'Nov: €200.00, Food & Groceries €150.00, No category €50.00'
    );
    expect(trendColumnLabel(dec, 'EUR')).toBe('Dec: €0.00');
  });
});

describe('reportHref', () => {
  it('keeps the currency when there is one', () => {
    expect(reportHref('2026-11', 'EUR')).toBe(
      '/reports?month=2026-11&currency=EUR'
    );
    expect(reportHref('2026-11', null)).toBe('/reports?month=2026-11');
  });
});
