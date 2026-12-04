import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: {
    shoppingTrip: { findFirst: vi.fn(), findMany: vi.fn() },
    purchaseLine: { findMany: vi.fn() },
    transaction: { findMany: vi.fn() },
  },
}));
vi.mock('@/lib/db', () => ({ db }));

import {
  getAttachableExpenses,
  getPendingTrips,
  getTripReceipt,
} from '@/lib/queries/shopping-trips';

const D = (v: string) => new Prisma.Decimal(v);

const tripRow = {
  id: 'trip-1',
  createdAt: new Date('2026-12-03T18:00:00.000Z'),
  shop: { id: 'shop-x', name: 'Shop X' },
  createdBy: { name: 'Vlad Banykin', email: 'v@example.com' },
  transaction: {
    id: 'tx-1',
    amount: D('847.50'),
    date: new Date('2026-12-03T17:55:00.000Z'),
    account: { id: 'acc-1', name: 'Card', currency: 'EUR' },
  },
  lines: [
    {
      id: 'line-1',
      listItemId: 'item-1',
      quantity: D('1'),
      unit: 'KG',
      price: D('189.90'),
      product: {
        id: 'p1',
        brand: 'Brand A',
        name: null,
        tags: [],
        kind: { id: 'kind-wings', name: 'Chicken wings' },
      },
    },
    {
      id: 'line-2',
      listItemId: null,
      quantity: null,
      unit: null,
      price: null,
      product: {
        id: 'p2',
        brand: null,
        name: null,
        tags: [],
        kind: { id: 'kind-milk', name: 'Milk' },
      },
    },
  ],
};

beforeEach(() => {
  for (const model of Object.values(db))
    for (const fn of Object.values(model)) fn.mockReset();
});

describe('getTripReceipt', () => {
  it('is null for a trip outside the household', async () => {
    db.shoppingTrip.findFirst.mockResolvedValue(null);

    expect(await getTripReceipt('h', 'trip-x')).toBeNull();
    expect(db.shoppingTrip.findFirst.mock.calls[0][0].where).toEqual({
      id: 'trip-x',
      householdId: 'h',
    });
  });

  it('sends money and quantities as numbers, with unit prices and totals', async () => {
    db.shoppingTrip.findFirst.mockResolvedValue(tripRow);
    db.purchaseLine.findMany.mockResolvedValue([]);

    const receipt = await getTripReceipt('h', 'trip-1');

    expect(receipt).toMatchObject({
      id: 'trip-1',
      shop: { id: 'shop-x', name: 'Shop X' },
      createdBy: 'Vlad',
      payment: {
        transactionId: 'tx-1',
        amount: 847.5,
        date: '2026-12-03T17:55:00.000Z',
        account: { id: 'acc-1', name: 'Card', currency: 'EUR' },
      },
      totals: { itemsTotal: 189.9, difference: 657.6, unpriced: 1 },
    });
    expect(receipt!.lines[0]).toMatchObject({
      id: 'line-1',
      kind: { id: 'kind-wings', name: 'Chicken wings' },
      product: { id: 'p1', brand: 'Brand A', name: null },
      quantity: 1,
      unit: 'KG',
      price: 189.9,
      unitPrice: { value: 189.9, per: 'kg' },
      lastElsewhere: null,
    });
    expect(receipt!.lines[1]).toMatchObject({ price: null, unitPrice: null });
  });

  it('finds the last unit price of each kind at another shop, in the same currency', async () => {
    db.shoppingTrip.findFirst.mockResolvedValue(tripRow);
    db.purchaseLine.findMany.mockResolvedValue([
      {
        price: D('104.40'),
        quantity: D('600'),
        unit: 'G',
        product: { kindId: 'kind-wings' },
        trip: {
          shop: { name: 'Shop Y' },
          transaction: { date: new Date('2026-11-28T10:00:00.000Z') },
        },
      },
      {
        price: D('180.00'),
        quantity: D('1'),
        unit: 'KG',
        product: { kindId: 'kind-wings' },
        trip: {
          shop: { name: 'Shop Z' },
          transaction: { date: new Date('2026-11-20T10:00:00.000Z') },
        },
      },
    ]);

    const receipt = await getTripReceipt('h', 'trip-1');

    expect(db.purchaseLine.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      price: { not: null },
      quantity: { not: null },
      product: { kindId: { in: ['kind-wings', 'kind-milk'] } },
      trip: {
        shopId: { not: 'shop-x' },
        transaction: { is: { account: { is: { currency: 'EUR' } } } },
      },
    });
    expect(receipt!.lines[0].lastElsewhere).toEqual({
      shopName: 'Shop Y',
      date: '2026-11-28T10:00:00.000Z',
      unitPrice: { value: 174, per: 'kg' },
    });
  });

  it("compares only within the line's unit base, newest purchase first", async () => {
    db.shoppingTrip.findFirst.mockResolvedValue(tripRow);
    db.purchaseLine.findMany.mockResolvedValue([
      {
        price: D('3.00'),
        quantity: D('6'),
        unit: 'PCS',
        product: { kindId: 'kind-wings' },
        trip: {
          shop: { name: 'Shop B' },
          transaction: { date: new Date('2026-12-01T10:00:00.000Z') },
        },
      },
      {
        price: D('8.00'),
        quantity: D('1'),
        unit: 'KG',
        product: { kindId: 'kind-wings' },
        trip: {
          shop: { name: 'Shop C' },
          transaction: { date: new Date('2026-11-25T10:00:00.000Z') },
        },
      },
    ]);

    const receipt = await getTripReceipt('h', 'trip-1');

    expect(db.purchaseLine.findMany.mock.calls[0][0].orderBy).toEqual({
      trip: { transaction: { date: 'desc' } },
    });
    expect(receipt!.lines[0].lastElsewhere).toEqual({
      shopName: 'Shop C',
      date: '2026-11-25T10:00:00.000Z',
      unitPrice: { value: 8, per: 'kg' },
    });
    // The milk line has no unit: nothing to compare.
    expect(receipt!.lines[1].lastElsewhere).toBeNull();
  });

  it('marks a deleted payment and skips the comparison', async () => {
    db.shoppingTrip.findFirst.mockResolvedValue({
      ...tripRow,
      transaction: null,
    });

    const receipt = await getTripReceipt('h', 'trip-1');

    expect(receipt!.payment).toBeNull();
    expect(receipt!.totals).toBeNull();
    expect(db.purchaseLine.findMany).not.toHaveBeenCalled();
  });
});

describe('getPendingTrips', () => {
  it('lists trips with an unpriced line, newest first', async () => {
    db.shoppingTrip.findMany.mockResolvedValue([
      {
        id: 'trip-1',
        createdAt: new Date('2026-12-03T18:00:00.000Z'),
        shop: { name: 'Shop X' },
        transaction: { amount: D('847.50'), account: { currency: 'EUR' } },
        _count: { lines: 12 },
      },
    ]);

    const trips = await getPendingTrips('h');

    expect(db.shoppingTrip.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        householdId: 'h',
        OR: [{ lines: { some: { price: null } } }, { lines: { none: {} } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    expect(trips).toEqual([
      {
        id: 'trip-1',
        createdAt: '2026-12-03T18:00:00.000Z',
        shopName: 'Shop X',
        amount: 847.5,
        currency: 'EUR',
        lineCount: 12,
      },
    ]);
  });
});

describe('getAttachableExpenses', () => {
  it("reads the household's expenses of the last 2 days that have no trip", async () => {
    const now = new Date('2026-12-04T12:00:00.000Z');
    db.transaction.findMany.mockResolvedValue([
      {
        id: 'tx-1',
        amount: D('12.30'),
        date: new Date('2026-12-04T11:00:00.000Z'),
        description: null,
        account: { name: 'Card', currency: 'EUR' },
        user: { name: 'Vlad Banykin', email: 'v@example.com' },
      },
    ]);

    const expenses = await getAttachableExpenses('h', now);

    expect(db.transaction.findMany.mock.calls[0][0]).toMatchObject({
      where: {
        account: { householdId: 'h' },
        type: 'EXPENSE',
        shoppingTrip: { is: null },
        date: { gte: new Date('2026-12-02T12:00:00.000Z') },
      },
      orderBy: { date: 'desc' },
      take: 20,
    });
    expect(expenses).toEqual([
      {
        id: 'tx-1',
        amount: 12.3,
        date: '2026-12-04T11:00:00.000Z',
        description: null,
        accountName: 'Card',
        currency: 'EUR',
        author: 'Vlad',
      },
    ]);
  });
});
