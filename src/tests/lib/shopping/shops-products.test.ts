import { Prisma } from '@/generated/prisma';
import {
  ensureUnspecifiedProducts,
  findOrCreateProduct,
  type ProductClient,
} from '@/lib/shopping/products';
import { findOrCreateShop, type ShopClient } from '@/lib/shopping/shops';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

describe('findOrCreateShop', () => {
  const findFirst = vi.fn();
  const create = vi.fn();
  const client = { shop: { findFirst, create } } as unknown as ShopClient;
  beforeEach(() => {
    findFirst.mockReset();
    create.mockReset();
  });

  it('reuses a shop whatever the case, spacing and LIKE wildcards', async () => {
    findFirst.mockResolvedValue({ id: 'shop-1', name: 'Shop 100%' });

    const shop = await findOrCreateShop(client, 'h', '  shop   100% ');

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        name: { equals: 'shop 100\\%', mode: 'insensitive' },
      },
    });
    expect(shop.id).toBe('shop-1');
    expect(create).not.toHaveBeenCalled();
  });

  it('creates it with the normalised name, and re-reads after a race', async () => {
    findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'shop-2' });
    create.mockRejectedValue(uniqueViolation());

    const shop = await findOrCreateShop(client, 'h', ' Lidl ');

    expect(create).toHaveBeenCalledWith({
      data: { householdId: 'h', name: 'Lidl' },
    });
    expect(shop.id).toBe('shop-2');
  });
});

describe('findOrCreateProduct', () => {
  const findFirst = vi.fn();
  const create = vi.fn();
  const client = { product: { findFirst, create } } as unknown as ProductClient;
  beforeEach(() => {
    findFirst.mockReset();
    create.mockReset();
  });

  it('matches brand and name case-insensitively, and a missing one as null', async () => {
    findFirst.mockResolvedValue({ id: 'p1' });

    await findOrCreateProduct(client, 'h', 'kind-1', {
      brand: ' brand  a ',
      name: '',
    });

    expect(findFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        kindId: 'kind-1',
        brand: { equals: 'brand a', mode: 'insensitive' },
        name: null,
      },
    });
  });

  it('creates the product with its tags, and re-reads after a race', async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'p2' });
    create.mockRejectedValue(uniqueViolation());

    const product = await findOrCreateProduct(client, 'h', 'kind-1', {
      brand: 'Brand A',
      name: 'marinated',
      tags: [' Marinated ', 'premium', 'premium', ''],
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        householdId: 'h',
        kindId: 'kind-1',
        brand: 'Brand A',
        name: 'marinated',
        tags: ['Marinated', 'premium'],
      },
    });
    expect(product.id).toBe('p2');
  });
});

describe('ensureUnspecifiedProducts', () => {
  it('inserts the missing ones without failing the transaction, then maps kind to product', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const findMany = vi.fn().mockResolvedValue([
      { id: 'p-a', kindId: 'kind-a' },
      { id: 'p-b', kindId: 'kind-b' },
    ]);
    const tx = {
      product: { createMany, findMany },
    } as unknown as ProductClient;

    const map = await ensureUnspecifiedProducts(tx, 'h', [
      'kind-a',
      'kind-b',
      'kind-a',
    ]);

    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          householdId: 'h',
          kindId: 'kind-a',
          brand: null,
          name: null,
          tags: [],
        },
        {
          householdId: 'h',
          kindId: 'kind-b',
          brand: null,
          name: null,
          tags: [],
        },
      ],
      skipDuplicates: true,
    });
    expect(findMany).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        kindId: { in: ['kind-a', 'kind-b'] },
        brand: null,
        name: null,
      },
      select: { id: true, kindId: true },
    });
    expect(map.get('kind-a')).toBe('p-a');
    expect(map.get('kind-b')).toBe('p-b');
  });

  it('does nothing for no kinds', async () => {
    const createMany = vi.fn();
    const tx = {
      product: { createMany, findMany: vi.fn() },
    } as unknown as ProductClient;

    expect((await ensureUnspecifiedProducts(tx, 'h', [])).size).toBe(0);
    expect(createMany).not.toHaveBeenCalled();
  });
});
