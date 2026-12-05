import { lineKey, mergeTripRows } from '@/lib/shopping/trip-lines';
import { describe, expect, it } from 'vitest';

const unspecified = new Map([
  ['k1', 'unspec-1'],
  ['k2', 'unspec-2'],
]);

const row = (
  id: string,
  overrides: Partial<Parameters<typeof mergeTripRows>[0][number]> = {}
) => ({
  id,
  kindId: 'k1',
  productId: null,
  quantity: null,
  unit: null,
  ...overrides,
});

describe('mergeTripRows', () => {
  it('sums the rows of one kind without a product into one line', () => {
    expect(
      mergeTripRows(
        [
          row('a', { quantity: 1, unit: 'L' }),
          row('b', { quantity: 500, unit: 'ML' }),
        ],
        unspecified
      )
    ).toEqual([
      { productId: 'unspec-1', quantity: 1.5, unit: 'L', itemIds: ['a', 'b'] },
    ]);
  });

  it('keeps two products of one kind apart', () => {
    const lines = mergeTripRows(
      [
        row('a', { productId: 'p1', quantity: 1, unit: 'PCS' }),
        row('b', { productId: 'p2', quantity: 1, unit: 'PCS' }),
      ],
      unspecified
    );

    expect(lines.map((line) => [line.productId, line.itemIds])).toEqual([
      ['p1', ['a']],
      ['p2', ['b']],
    ]);
  });

  it('makes one line per dimension; a row without a quantity joins the first', () => {
    expect(
      mergeTripRows(
        [
          row('a', { productId: 'p1', quantity: 1, unit: 'KG' }),
          row('b', { productId: 'p1', quantity: 3, unit: 'PCS' }),
          row('c', { productId: 'p1' }),
        ],
        unspecified
      )
    ).toEqual([
      { productId: 'p1', quantity: 1, unit: 'KG', itemIds: ['a', 'c'] },
      { productId: 'p1', quantity: 3, unit: 'PCS', itemIds: ['b'] },
    ]);
  });

  it('makes one line without a quantity when no row has one', () => {
    expect(mergeTripRows([row('a'), row('b')], unspecified)).toEqual([
      {
        productId: 'unspec-1',
        quantity: null,
        unit: null,
        itemIds: ['a', 'b'],
      },
    ]);
  });

  it('orders the lines by the first row of each group', () => {
    const lines = mergeTripRows(
      [row('a', { kindId: 'k2' }), row('b'), row('c', { kindId: 'k2' })],
      unspecified
    );

    expect(lines.map((line) => line.itemIds)).toEqual([['a', 'c'], ['b']]);
  });
});

describe('lineKey', () => {
  it('tells apart the lines of one product by unit', () => {
    const keys = new Set([
      lineKey({ productId: 'p1', unit: 'KG' }),
      lineKey({ productId: 'p1', unit: 'PCS' }),
      lineKey({ productId: 'p1', unit: null }),
    ]);
    expect(keys.size).toBe(3);
  });
});
