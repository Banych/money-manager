import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findOrCreateProduct, findOrCreateKind } = vi.hoisted(() => ({
  findOrCreateProduct: vi.fn(),
  findOrCreateKind: vi.fn(),
}));
vi.mock('@/lib/shopping/products', () => ({ findOrCreateProduct }));
vi.mock('@/lib/shopping/kinds', () => ({ findOrCreateKind }));

import { addLine, deleteLine, updateLine } from '@/lib/shopping/lines';
import type { TripClient } from '@/lib/shopping/trips';

const tx = {
  $queryRaw: vi.fn(),
  purchaseLine: { updateMany: vi.fn(), deleteMany: vi.fn(), create: vi.fn() },
  shoppingListItem: { updateMany: vi.fn() },
};
const dbMock = {
  purchaseLine: { findFirst: vi.fn() },
  productKind: { findFirst: vi.fn() },
  $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) =>
    callback(tx)
  ),
};
const db = dbMock as unknown as TripClient;

beforeEach(() => {
  tx.$queryRaw.mockReset().mockResolvedValue([{ id: 'trip-1' }]);
  for (const f of Object.values(tx.purchaseLine)) f.mockReset();
  tx.shoppingListItem.updateMany.mockReset();
  dbMock.purchaseLine.findFirst.mockReset();
  dbMock.productKind.findFirst.mockReset();
  findOrCreateProduct.mockReset();
  findOrCreateKind.mockReset();
  tx.purchaseLine.updateMany.mockResolvedValue({ count: 1 });
  tx.purchaseLine.deleteMany.mockResolvedValue({ count: 1 });
  tx.purchaseLine.create.mockResolvedValue({ id: 'line-new' });
});

describe('updateLine', () => {
  beforeEach(() => {
    dbMock.purchaseLine.findFirst.mockResolvedValue({
      tripId: 'trip-1',
      product: { kindId: 'kind-1' },
    });
  });

  it('rounds the price to cents and keeps fields it was not sent', async () => {
    await updateLine(db, 'h', 'line-1', { price: 0.005 });

    expect(tx.purchaseLine.updateMany).toHaveBeenCalledWith({
      where: { id: 'line-1', tripId: 'trip-1', householdId: 'h' },
      data: { price: 0.01 },
    });
    expect(findOrCreateProduct).not.toHaveBeenCalled();
  });

  it("picks the product by brand and name under the line's kind, on db", async () => {
    findOrCreateProduct.mockResolvedValue({ id: 'prod-a' });

    await updateLine(db, 'h', 'line-1', {
      brand: 'Brand A',
      name: null,
      tags: ['x'],
      quantity: 0.6,
      unit: 'KG',
    });

    expect(findOrCreateProduct).toHaveBeenCalledWith(db, 'h', 'kind-1', {
      brand: 'Brand A',
      name: null,
      tags: ['x'],
    });
    expect(tx.purchaseLine.updateMany.mock.calls[0][0].data).toEqual({
      productId: 'prod-a',
      quantity: 0.6,
      unit: 'KG',
    });
  });

  it('clears a price and a quantity with null', async () => {
    await updateLine(db, 'h', 'line-1', {
      price: null,
      quantity: null,
      unit: null,
    });

    expect(tx.purchaseLine.updateMany.mock.calls[0][0].data).toEqual({
      price: null,
      quantity: null,
      unit: null,
    });
  });

  it("refuses another household's line", async () => {
    dbMock.purchaseLine.findFirst.mockResolvedValue(null);

    await expect(updateLine(db, 'h', 'line-x', { price: 1 })).rejects.toEqual(
      new ShoppingNotFoundError('Line not found')
    );
    expect(dbMock.purchaseLine.findFirst.mock.calls[0][0].where).toEqual({
      id: 'line-x',
      householdId: 'h',
    });
  });

  it('answers not found when the trip was undone meanwhile', async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(updateLine(db, 'h', 'line-1', { price: 1 })).rejects.toEqual(
      new ShoppingNotFoundError('Line not found')
    );
    expect(tx.purchaseLine.updateMany).not.toHaveBeenCalled();
  });
});

describe('deleteLine', () => {
  it('puts every row of a deleted line back on the list, unticked', async () => {
    dbMock.purchaseLine.findFirst.mockResolvedValue({ tripId: 'trip-1' });

    await deleteLine(db, 'h', 'line-1');

    expect(dbMock.purchaseLine.findFirst.mock.calls[0][0].select).toEqual({
      tripId: true,
    });
    expect(tx.shoppingListItem.updateMany).toHaveBeenCalledWith({
      where: { purchaseLineId: 'line-1', tripId: 'trip-1', householdId: 'h' },
      data: {
        tripId: null,
        checkedAt: null,
        checkedById: null,
        purchaseLineId: null,
      },
    });
    // Before the delete: the foreign key's SET NULL would erase the link.
    expect(
      tx.shoppingListItem.updateMany.mock.invocationCallOrder[0]
    ).toBeLessThan(tx.purchaseLine.deleteMany.mock.invocationCallOrder[0]);
  });

  it('deletes the line under the trip lock', async () => {
    dbMock.purchaseLine.findFirst.mockResolvedValue({
      tripId: 'trip-1',
      product: { kindId: 'k' },
    });

    await deleteLine(db, 'h', 'line-1');

    expect(tx.$queryRaw).toHaveBeenCalled();
    expect(tx.purchaseLine.deleteMany).toHaveBeenCalledWith({
      where: { id: 'line-1', tripId: 'trip-1', householdId: 'h' },
    });
  });

  it('answers not found for a line already gone', async () => {
    dbMock.purchaseLine.findFirst.mockResolvedValue({
      tripId: 'trip-1',
      product: { kindId: 'k' },
    });
    tx.purchaseLine.deleteMany.mockResolvedValue({ count: 0 });

    await expect(deleteLine(db, 'h', 'line-1')).rejects.toEqual(
      new ShoppingNotFoundError('Line not found')
    );
  });
});

describe('addLine', () => {
  it('finds or creates the kind and product on db, then adds the line under the trip lock', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'kind-choc' });
    findOrCreateProduct.mockResolvedValue({ id: 'prod-c' });

    const id = await addLine(db, 'h', 'trip-1', {
      kindName: 'Chocolate',
      brand: 'C',
      name: null,
      quantity: 100,
      unit: 'G',
      price: 65,
    });

    expect(id).toBe('line-new');
    expect(findOrCreateKind).toHaveBeenCalledWith(
      db,
      'h',
      'Chocolate',
      undefined
    );
    expect(findOrCreateProduct).toHaveBeenCalledWith(db, 'h', 'kind-choc', {
      brand: 'C',
      name: null,
      tags: undefined,
    });
    expect(tx.purchaseLine.create).toHaveBeenCalledWith({
      data: {
        householdId: 'h',
        tripId: 'trip-1',
        productId: 'prod-c',
        quantity: 100,
        unit: 'G',
        price: 65,
      },
    });
  });

  it('gives a kind it creates the category sent with it', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'kind-bat' });
    findOrCreateProduct.mockResolvedValue({ id: 'prod-b' });

    await addLine(db, 'h', 'trip-1', {
      kindName: 'Batteries',
      categoryId: 'cat-9',
    });

    expect(findOrCreateKind).toHaveBeenCalledWith(
      db,
      'h',
      'Batteries',
      'cat-9'
    );
  });

  it("refuses another household's kind id", async () => {
    dbMock.productKind.findFirst.mockResolvedValue(null);

    await expect(
      addLine(db, 'h', 'trip-1', { kindId: 'kind-x' })
    ).rejects.toEqual(new ShoppingNotFoundError('Kind not found'));
  });

  it("refuses another household's trip", async () => {
    dbMock.productKind.findFirst.mockResolvedValue({ id: 'kind-1' });
    findOrCreateProduct.mockResolvedValue({ id: 'p' });
    tx.$queryRaw.mockResolvedValue([]);

    await expect(
      addLine(db, 'h', 'trip-x', { kindId: 'kind-1' })
    ).rejects.toEqual(new ShoppingNotFoundError('Trip not found'));
    expect(tx.purchaseLine.create).not.toHaveBeenCalled();
  });
});
