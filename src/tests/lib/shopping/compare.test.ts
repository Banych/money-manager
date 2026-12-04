import {
  filterByTag,
  rankLatestPrices,
  type PriceRow,
} from '@/lib/shopping/compare';
import { describe, expect, it } from 'vitest';

const row = (overrides: Partial<PriceRow>): PriceRow => ({
  productId: 'p1',
  brand: 'A',
  name: null,
  tags: [],
  shopName: 'Shop X',
  currency: 'EUR',
  date: '2026-12-01T10:00:00.000Z',
  unitPrice: { value: 10, per: 'kg' },
  ...overrides,
});

describe('rankLatestPrices', () => {
  it('ranks cheapest first within one currency and base', () => {
    const groups = rankLatestPrices([
      row({ productId: 'p1', unitPrice: { value: 12, per: 'kg' } }),
      row({ productId: 'p2', unitPrice: { value: 9, per: 'kg' } }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ currency: 'EUR', per: 'kg' });
    expect(groups[0].rows.map((r) => r.productId)).toEqual(['p2', 'p1']);
  });

  it('never mixes currencies or unit bases', () => {
    const groups = rankLatestPrices([
      row({
        productId: 'p1',
        currency: 'EUR',
        unitPrice: { value: 1, per: 'kg' },
      }),
      row({
        productId: 'p2',
        currency: 'USD',
        unitPrice: { value: 1, per: 'kg' },
      }),
      row({
        productId: 'p3',
        currency: 'EUR',
        unitPrice: { value: 1, per: 'pcs' },
      }),
    ]);

    expect(groups.map((g) => `${g.currency}/${g.per}`).sort()).toEqual([
      'EUR/kg',
      'EUR/pcs',
      'USD/kg',
    ]);
    for (const group of groups) expect(group.rows).toHaveLength(1);
  });

  it("keeps only a product's newest price at each shop", () => {
    const groups = rankLatestPrices([
      row({
        productId: 'p1',
        shopName: 'Shop X',
        date: '2026-11-01T00:00:00.000Z',
        unitPrice: { value: 5, per: 'kg' },
      }),
      row({
        productId: 'p1',
        shopName: 'Shop X',
        date: '2026-12-01T00:00:00.000Z',
        unitPrice: { value: 8, per: 'kg' },
      }),
      row({
        productId: 'p1',
        shopName: 'Shop Y',
        date: '2026-10-01T00:00:00.000Z',
        unitPrice: { value: 6, per: 'kg' },
      }),
    ]);

    expect(groups[0].rows.map((r) => [r.shopName, r.unitPrice.value])).toEqual([
      ['Shop Y', 6],
      ['Shop X', 8],
    ]);
  });

  it('groups a shop name containing the separator correctly', () => {
    const groups = rankLatestPrices([row({ shopName: 'A|B shop' })]);

    expect(groups[0].rows[0].shopName).toBe('A|B shop');
  });

  it('keeps the cheaper of two same-day purchases at one shop, in any order', () => {
    const a = row({ productId: 'p1', unitPrice: { value: 9, per: 'kg' } });
    const b = row({ productId: 'p1', unitPrice: { value: 5, per: 'kg' } });

    expect(rankLatestPrices([a, b])[0].rows[0].unitPrice.value).toBe(5);
    expect(rankLatestPrices([b, a])[0].rows[0].unitPrice.value).toBe(5);
  });

  it('gives the same result whatever order the rows arrive in', () => {
    const rows = [
      row({
        productId: 'p2',
        currency: 'USD',
        unitPrice: { value: 3, per: 'kg' },
      }),
      row({ productId: 'p1', unitPrice: { value: 2, per: 'pcs' } }),
      row({
        productId: 'p3',
        shopName: 'Shop B',
        unitPrice: { value: 4, per: 'kg' },
      }),
      row({
        productId: 'p4',
        shopName: 'Shop A',
        unitPrice: { value: 4, per: 'kg' },
      }),
    ];
    const shape = (input: PriceRow[]) =>
      rankLatestPrices(input).map((g) => [
        g.currency,
        g.per,
        g.rows.map((r) => r.productId),
      ]);

    expect(shape(rows)).toEqual(shape([...rows].reverse()));
    expect(shape(rows)).toEqual([
      ['EUR', 'kg', ['p3', 'p4']],
      ['EUR', 'pcs', ['p1']],
      ['USD', 'kg', ['p2']],
    ]);
  });

  it('breaks a tie on price by the newer date', () => {
    const groups = rankLatestPrices([
      row({ productId: 'p1', date: '2026-11-01T00:00:00.000Z' }),
      row({ productId: 'p2', date: '2026-12-01T00:00:00.000Z' }),
    ]);

    expect(groups[0].rows.map((r) => r.productId)).toEqual(['p2', 'p1']);
  });
});

describe('filterByTag', () => {
  it('keeps products carrying the tag, any case, and drops empty groups', () => {
    const groups = rankLatestPrices([
      row({ productId: 'p1', tags: ['Marinated'] }),
      row({ productId: 'p2', tags: [] }),
      row({ productId: 'p3', currency: 'USD', tags: [] }),
    ]);

    const filtered = filterByTag(groups, 'marinated');

    expect(filtered).toHaveLength(1);
    expect(filtered[0].rows.map((r) => r.productId)).toEqual(['p1']);
    expect(filterByTag(groups, '')).toBe(groups);
  });
});
