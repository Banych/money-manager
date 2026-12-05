import { Prisma } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => ({
  db: { recipe: { findMany: vi.fn(), findFirst: vi.fn() } },
}));
vi.mock('@/lib/db', () => ({ db }));

import { getRecipe, getRecipes } from '@/lib/queries/recipes';

beforeEach(() => {
  db.recipe.findMany.mockReset();
  db.recipe.findFirst.mockReset();
});

describe('getRecipes', () => {
  it("lists the household's recipes by name with their ingredient counts", async () => {
    db.recipe.findMany.mockResolvedValue([
      {
        id: 'r1',
        name: 'Chicken curry',
        servings: 2,
        _count: { ingredients: 5 },
      },
    ]);

    expect(await getRecipes('h')).toEqual([
      { id: 'r1', name: 'Chicken curry', servings: 2, ingredientCount: 5 },
    ]);
    const args = db.recipe.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ householdId: 'h' });
    expect(args.orderBy).toEqual({ name: 'asc' });
  });
});

describe('getRecipe', () => {
  it("filters by the household and answers null for another's", async () => {
    db.recipe.findFirst.mockResolvedValue(null);

    expect(await getRecipe('h', 'r1')).toBeNull();
    expect(db.recipe.findFirst.mock.calls[0][0].where).toEqual({
      id: 'r1',
      householdId: 'h',
    });
  });

  it('returns ingredients in order with quantities as numbers', async () => {
    db.recipe.findFirst.mockResolvedValue({
      id: 'r1',
      householdId: 'h',
      name: 'Chicken curry',
      servings: 2,
      method: null,
      createdById: 'u',
      createdAt: new Date(),
      updatedAt: new Date(),
      ingredients: [
        {
          id: 'i1',
          recipeId: 'r1',
          kindId: 'k1',
          kind: { name: 'Rice', categoryId: 'c1' },
          quantity: new Prisma.Decimal('0.125'),
          unit: 'KG',
          note: null,
          position: 0,
        },
        {
          id: 'i2',
          recipeId: 'r1',
          kindId: 'k2',
          kind: { name: 'Salt', categoryId: null },
          quantity: null,
          unit: null,
          note: 'to taste',
          position: 1,
        },
      ],
    });

    expect(await getRecipe('h', 'r1')).toEqual({
      id: 'r1',
      name: 'Chicken curry',
      servings: 2,
      method: null,
      createdById: 'u',
      ingredients: [
        {
          id: 'i1',
          kindId: 'k1',
          kindName: 'Rice',
          categoryId: 'c1',
          quantity: 0.125,
          unit: 'KG',
          note: null,
          position: 0,
        },
        {
          id: 'i2',
          kindId: 'k2',
          kindName: 'Salt',
          categoryId: null,
          quantity: null,
          unit: null,
          note: 'to taste',
          position: 1,
        },
      ],
    });
    expect(
      db.recipe.findFirst.mock.calls[0][0].include.ingredients.orderBy
    ).toEqual({ position: 'asc' });
  });
});
