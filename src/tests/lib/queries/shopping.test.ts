import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany, categoryFindMany } = vi.hoisted(() => ({
  findMany: vi.fn(),
  categoryFindMany: vi.fn(),
}));
vi.mock('@/lib/db', () => ({
  db: {
    shoppingListItem: { findMany },
    productCategory: { findMany: categoryFindMany },
  },
}));

import {
  getProductCategories,
  getShoppingCardRows,
  getShoppingList,
  shoppingListItemInclude,
  toShoppingListItemJson,
  type ShoppingListItemRow,
} from '@/lib/queries/shopping';

const meat = {
  id: 'cat-meat',
  householdId: 'h',
  name: 'Meat & fish',
  sortOrder: 1,
};
const dairy = {
  id: 'cat-dairy',
  householdId: 'h',
  name: 'Dairy & eggs',
  sortOrder: 2,
};

const row = (overrides: Partial<ShoppingListItemRow>): ShoppingListItemRow => ({
  id: 'item',
  clientId: null,
  householdId: 'h',
  kindId: 'kind',
  kind: {
    id: 'kind',
    householdId: 'h',
    name: 'Milk',
    categoryId: null,
    category: null,
  },
  productId: null,
  product: null,
  quantity: null,
  unit: null,
  note: null,
  recipeId: null,
  recipe: null,
  purchaseLineId: null,
  addedById: 'user-1',
  addedBy: { name: 'Vlad Banykin', email: 'vlad@example.com' },
  checkedAt: null,
  checkedById: null,
  checkedBy: null,
  tripId: null,
  createdAt: new Date('2026-12-04T10:00:00.000Z'),
  ...overrides,
});

beforeEach(() => findMany.mockReset());

describe('getShoppingList', () => {
  it("reads the household's open items with the shared include", async () => {
    findMany.mockResolvedValue([]);

    await getShoppingList('household-1');

    expect(findMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1', tripId: null },
      include: shoppingListItemInclude,
      orderBy: [{ createdAt: 'asc' }],
    });
  });

  it('sorts by category order, items without a category last, then by age', async () => {
    findMany.mockResolvedValue([
      row({ id: 'loose', createdAt: new Date('2026-12-04T08:00:00Z') }),
      row({
        id: 'milk',
        kind: {
          id: 'k1',
          householdId: 'h',
          name: 'Milk',
          categoryId: dairy.id,
          category: dairy,
        },
        createdAt: new Date('2026-12-04T09:00:00Z'),
      }),
      row({
        id: 'wings-late',
        kind: {
          id: 'k2',
          householdId: 'h',
          name: 'Wings',
          categoryId: meat.id,
          category: meat,
        },
        createdAt: new Date('2026-12-04T11:00:00Z'),
      }),
      row({
        id: 'wings-early',
        kind: {
          id: 'k3',
          householdId: 'h',
          name: 'Fish',
          categoryId: meat.id,
          category: meat,
        },
        createdAt: new Date('2026-12-04T10:00:00Z'),
      }),
    ]);

    const list = await getShoppingList('h');

    expect(list.map((item) => item.id)).toEqual([
      'wings-early',
      'wings-late',
      'milk',
      'loose',
    ]);
  });
});

describe('toShoppingListItemJson', () => {
  it('sends who added the row by id, so the list can tell you from the partner', () => {
    expect(toShoppingListItemJson(row({ addedById: 'user-2' })).addedById).toBe(
      'user-2'
    );
  });

  it('sends the dish a row was added for', () => {
    expect(
      toShoppingListItemJson(
        row({ recipeId: 'r1', recipe: { id: 'r1', name: 'Chicken curry' } })
      ).recipe
    ).toEqual({ id: 'r1', name: 'Chicken curry' });
  });

  it('sends no dish for a row added by hand', () => {
    expect(toShoppingListItemJson(row({})).recipe).toBeNull();
  });

  it('keeps three decimals of a quantity', () => {
    const json = toShoppingListItemJson(
      row({ quantity: new Prisma.Decimal('0.125'), unit: 'KG' })
    );

    expect(json.quantity).toBe(0.125);
    expect(json.unit).toBe('KG');
  });

  it('sends dates as ISO strings and people as their display names', () => {
    const json = toShoppingListItemJson(
      row({
        checkedAt: new Date('2026-12-04T12:30:00.000Z'),
        checkedById: 'user-2',
        checkedBy: { name: null, email: 'partner@example.com' },
        product: {
          id: 'p1',
          householdId: 'h',
          kindId: 'kind',
          brand: 'Brand A',
          name: 'marinated',
          tags: ['marinated'],
          createdAt: new Date('2026-12-01T00:00:00Z'),
        },
      })
    );

    expect(json).toEqual({
      id: 'item',
      clientId: null,
      kind: { id: 'kind', name: 'Milk', category: null },
      product: { id: 'p1', brand: 'Brand A', name: 'marinated' },
      quantity: null,
      unit: null,
      note: null,
      recipe: null,
      addedBy: 'Vlad',
      addedById: 'user-1',
      checkedAt: '2026-12-04T12:30:00.000Z',
      checkedBy: 'partner',
      checkedById: 'user-2',
      createdAt: '2026-12-04T10:00:00.000Z',
    });
  });

  it('sends a category as id, name and order', () => {
    const json = toShoppingListItemJson(
      row({
        kind: {
          id: 'k',
          householdId: 'h',
          name: 'Wings',
          categoryId: meat.id,
          category: meat,
        },
      })
    );

    expect(json.kind.category).toEqual({
      id: 'cat-meat',
      name: 'Meat & fish',
      sortOrder: 1,
    });
  });
});

describe('getProductCategories', () => {
  it("reads the household's categories in list order", async () => {
    const categories = [{ id: 'cat-1', name: 'Fruit & veg', sortOrder: 0 }];
    categoryFindMany.mockResolvedValue(categories);

    expect(await getProductCategories('household-1')).toEqual(categories);
    expect(categoryFindMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1' },
      select: { id: true, name: true, sortOrder: true },
      orderBy: { sortOrder: 'asc' },
    });
  });
});

describe('getShoppingCardRows', () => {
  it("reads the household's open rows for the home card", async () => {
    const createdAt = new Date('2026-12-05T10:00:00.000Z');
    findMany.mockResolvedValue([
      {
        kind: { name: 'Beets' },
        checkedAt: null,
        createdAt,
        recipe: { id: 'r1', name: 'Borscht' },
      },
      { kind: { name: 'Milk' }, checkedAt: createdAt, createdAt, recipe: null },
    ]);

    expect(await getShoppingCardRows('h')).toEqual([
      {
        kindName: 'Beets',
        checked: false,
        createdAt,
        recipe: { id: 'r1', name: 'Borscht' },
      },
      { kindName: 'Milk', checked: true, createdAt, recipe: null },
    ]);
    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ householdId: 'h', tripId: null });
    expect(args.orderBy).toEqual({ createdAt: 'asc' });
  });
});
