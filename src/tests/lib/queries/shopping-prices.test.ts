import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: {
    purchaseLine: { findMany: vi.fn() },
    productKind: { findFirst: vi.fn(), findMany: vi.fn() },
    product: { findFirst: vi.fn(), findMany: vi.fn() },
  },
}));
vi.mock('@/lib/db', () => ({ db }));

import {
  getKindComparison,
  getPriceIndex,
  getProductHistory,
} from '@/lib/queries/shopping-prices';

const D = (v: string) => new Prisma.Decimal(v);
const line = (o: Record<string, unknown> = {}) => ({
  id: 'l1',
  tripId: 't1',
  price: D('4.50'),
  quantity: D('500'),
  unit: 'G',
  product: {
    id: 'p1',
    brand: 'A',
    name: null,
    tags: ['bio'],
    kind: { id: 'k1', name: 'Wings' },
  },
  trip: {
    createdAt: new Date('2026-12-02T10:00:00.000Z'),
    shop: { name: 'Shop X' },
    transaction: {
      date: new Date('2026-12-01T10:00:00.000Z'),
      account: { currency: 'EUR' },
    },
  },
  ...o,
});

beforeEach(() => {
  for (const m of Object.values(db))
    for (const f of Object.values(m)) f.mockReset();
});

describe('getPriceIndex', () => {
  const meat = { id: 'c-meat', name: 'Meat & fish', sortOrder: 2 };
  const fruit = { id: 'c-fruit', name: 'Fruit & veg', sortOrder: 1 };

  it('lists every kind of the household by category, with its best unit price per currency and unit', async () => {
    db.productKind.findMany.mockResolvedValue([
      { id: 'k0', name: 'Apples', category: fruit },
      { id: 'k2', name: 'Batteries', category: null },
      { id: 'k3', name: 'Beef', category: meat },
      { id: 'k1', name: 'Wings', category: meat },
    ]);
    db.purchaseLine.findMany.mockResolvedValue([
      line(),
      line({
        id: 'l2',
        price: D('8.00'),
        quantity: D('1'),
        unit: 'KG',
        product: { ...line().product, id: 'p2' },
      }),
      line({
        id: 'l3',
        product: {
          id: 'p3',
          brand: null,
          name: null,
          tags: [],
          kind: { id: 'k0', name: 'Apples' },
        },
      }),
    ]);

    const index = await getPriceIndex('h');

    expect(db.productKind.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
    });
    expect(db.purchaseLine.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      price: { not: null },
      quantity: { not: null },
      unit: { not: null },
      trip: { transaction: { isNot: null } },
    });
    expect(index).toEqual([
      {
        id: 'c-fruit',
        name: 'Fruit & veg',
        kinds: [
          {
            id: 'k0',
            name: 'Apples',
            best: [
              { currency: 'EUR', per: 'kg', value: 9, shopName: 'Shop X' },
            ],
          },
        ],
      },
      {
        id: 'c-meat',
        name: 'Meat & fish',
        kinds: [
          // A kind never priced is listed too, for browsing.
          { id: 'k3', name: 'Beef', best: [] },
          {
            id: 'k1',
            name: 'Wings',
            best: [
              { currency: 'EUR', per: 'kg', value: 8, shopName: 'Shop X' },
            ],
          },
        ],
      },
      {
        id: null,
        name: 'No category',
        kinds: [{ id: 'k2', name: 'Batteries', best: [] }],
      },
    ]);
  });

  it('is empty for a household with no kinds', async () => {
    db.productKind.findMany.mockResolvedValue([]);
    db.purchaseLine.findMany.mockResolvedValue([]);

    expect(await getPriceIndex('h')).toEqual([]);
  });
});

describe('getKindComparison', () => {
  it("is null for another household's kind", async () => {
    db.productKind.findFirst.mockResolvedValue(null);

    expect(await getKindComparison('h', 'k-x')).toBeNull();
    expect(db.productKind.findFirst.mock.calls[0][0].where).toEqual({
      id: 'k-x',
      householdId: 'h',
    });
    expect(db.purchaseLine.findMany).not.toHaveBeenCalled();
  });

  it("ranks the kind's prices and lists its tags", async () => {
    db.productKind.findFirst.mockResolvedValue({
      id: 'k1',
      name: 'Wings',
      categoryId: null,
    });
    db.product.findMany.mockResolvedValue([]);
    db.purchaseLine.findMany.mockResolvedValue([
      line(),
      line({
        id: 'l2',
        price: D('8.00'),
        quantity: D('1'),
        unit: 'KG',
        product: { ...line().product, id: 'p2', tags: ['Premium', 'bio'] },
      }),
    ]);

    const result = await getKindComparison('h', 'k1');

    expect(db.purchaseLine.findMany.mock.calls[0][0].where).toMatchObject({
      householdId: 'h',
      product: { kindId: 'k1' },
    });
    expect(result!.kind).toEqual({ id: 'k1', name: 'Wings', categoryId: null });
    expect(result!.tags).toEqual(['bio', 'Premium']);
    expect(
      result!.groups[0].rows.map((r) => [r.productId, r.unitPrice.value])
    ).toEqual([
      ['p2', 8],
      ['p1', 9],
    ]);
    expect(result!.groups[0].rows[1].date).toBe('2026-12-01T10:00:00.000Z');
  });

  it("lists every product of the kind, priced or not, so each one's page can be opened", async () => {
    db.productKind.findFirst.mockResolvedValue({
      id: 'k1',
      name: 'Wings',
      categoryId: 'c-meat',
    });
    db.purchaseLine.findMany.mockResolvedValue([]);
    db.product.findMany.mockResolvedValue([
      { id: 'p1', brand: 'A', name: null, tags: [] },
      { id: 'p9', brand: null, name: null, tags: [] },
    ]);

    const result = await getKindComparison('h', 'k1');

    expect(db.product.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      kindId: 'k1',
    });
    expect(result!.kind.categoryId).toBe('c-meat');
    expect(result!.groups).toEqual([]);
    expect(result!.products).toEqual([
      { id: 'p1', brand: 'A', name: null, tags: [] },
      { id: 'p9', brand: null, name: null, tags: [] },
    ]);
  });

  it('lists a tag once whatever its case', async () => {
    db.productKind.findFirst.mockResolvedValue({ id: 'k1', name: 'Wings' });
    db.product.findMany.mockResolvedValue([]);
    db.purchaseLine.findMany.mockResolvedValue([
      line({ product: { ...line().product, tags: ['Premium'] } }),
      line({
        id: 'l2',
        product: { ...line().product, id: 'p2', tags: ['premium'] },
      }),
    ]);

    expect((await getKindComparison('h', 'k1'))!.tags).toEqual(['Premium']);
  });
});

describe('getProductHistory', () => {
  it("is null for another household's product", async () => {
    db.product.findFirst.mockResolvedValue(null);

    expect(await getProductHistory('h', 'p-x')).toBeNull();
    expect(db.product.findFirst.mock.calls[0][0].where).toEqual({
      id: 'p-x',
      householdId: 'h',
    });
  });

  it('lists every priced purchase, newest first, including one whose payment was deleted', async () => {
    db.product.findFirst.mockResolvedValue({
      id: 'p1',
      brand: 'A',
      name: null,
      tags: ['bio'],
      kind: { id: 'k1', name: 'Wings' },
    });
    db.purchaseLine.findMany.mockResolvedValue([
      line({ id: 'old', trip: { ...line().trip, transaction: null } }),
      line({
        id: 'new',
        trip: {
          ...line().trip,
          transaction: {
            date: new Date('2026-12-03T10:00:00.000Z'),
            account: { currency: 'EUR' },
          },
        },
      }),
    ]);

    const result = await getProductHistory('h', 'p1');

    expect(result!.product).toMatchObject({
      id: 'p1',
      kind: { id: 'k1', name: 'Wings' },
    });
    expect(
      result!.rows.map((r) => [
        r.lineId,
        r.date,
        r.currency,
        r.price,
        r.quantity,
      ])
    ).toEqual([
      ['new', '2026-12-03T10:00:00.000Z', 'EUR', 4.5, 500],
      ['old', '2026-12-02T10:00:00.000Z', null, 4.5, 500],
    ]);
    expect(result!.rows[0].unitPrice).toEqual({ value: 9, per: 'kg' });
  });
});
