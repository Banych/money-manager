import { Prisma } from '@/generated/prisma';
import {
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import type { RecipeInput } from '@/lib/validators/recipe.validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findOrCreateKind } = vi.hoisted(() => ({ findOrCreateKind: vi.fn() }));
vi.mock('@/lib/shopping/kinds', () => ({ findOrCreateKind }));

import {
  createRecipe,
  deleteRecipe,
  replaceRecipe,
  type RecipeClient,
} from '@/lib/recipes/recipes';

const calls: string[] = [];
const tx = {
  recipe: { create: vi.fn(), updateMany: vi.fn() },
  recipeIngredient: { createMany: vi.fn(), deleteMany: vi.fn() },
};
const fake = {
  productKind: { findMany: vi.fn() },
  recipe: { findFirst: vi.fn(), deleteMany: vi.fn() },
  $transaction: vi.fn(),
};
const client = fake as unknown as RecipeClient;

const input = (overrides: Partial<RecipeInput> = {}): RecipeInput => ({
  name: 'Chicken curry',
  servings: 2,
  method: null,
  ingredients: [{ kindId: 'k1', quantity: 0.5, unit: 'KG' }],
  ...overrides,
});

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

beforeEach(() => {
  calls.length = 0;
  for (const group of [tx.recipe, tx.recipeIngredient, fake.recipe]) {
    for (const f of Object.values(group)) f.mockReset();
  }
  fake.productKind.findMany.mockReset();
  findOrCreateKind.mockReset();
  findOrCreateKind.mockImplementation(async () => {
    calls.push('findOrCreateKind');
    return { id: 'k-new' };
  });
  fake.$transaction.mockReset();
  fake.$transaction.mockImplementation(async (callback) => {
    calls.push('$transaction');
    return callback(tx);
  });
  fake.productKind.findMany.mockImplementation(async ({ where }) =>
    where.id.in.map((id: string) => ({ id }))
  );
  fake.recipe.findFirst.mockResolvedValue(null);
  tx.recipe.create.mockResolvedValue({ id: 'r1' });
  tx.recipe.updateMany.mockResolvedValue({ count: 1 });
});

describe('createRecipe', () => {
  it('resolves kinds by id within the household, 404 for a foreign one', async () => {
    fake.productKind.findMany.mockResolvedValue([]);

    await expect(createRecipe(client, 'h', 'u', input())).rejects.toEqual(
      new ShoppingNotFoundError('Kind not found')
    );
    expect(fake.productKind.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['k1'] }, householdId: 'h' },
      select: { id: true },
    });
    expect(tx.recipe.create).not.toHaveBeenCalled();
  });

  it('finds or creates kinds named by name, before the transaction', async () => {
    await createRecipe(
      client,
      'h',
      'u',
      input({ ingredients: [{ kindName: 'Onions', categoryId: 'c1' }] })
    );

    expect(findOrCreateKind).toHaveBeenCalledWith(client, 'h', 'Onions', 'c1');
    expect(calls).toEqual(['findOrCreateKind', '$transaction']);
  });

  it('refuses the same kind twice', async () => {
    findOrCreateKind.mockResolvedValue({ id: 'k1' });

    await expect(
      createRecipe(
        client,
        'h',
        'u',
        input({ ingredients: [{ kindId: 'k1' }, { kindName: 'Onions' }] })
      )
    ).rejects.toEqual(
      new ShoppingInvalidError('Each kind can appear once in a recipe')
    );
    expect(fake.$transaction).not.toHaveBeenCalled();
  });

  it('refuses a name the household already has, any case', async () => {
    fake.recipe.findFirst.mockResolvedValue({ id: 'other' });

    await expect(createRecipe(client, 'h', 'u', input())).rejects.toEqual(
      new ShoppingConflictError('A recipe with this name already exists')
    );
    expect(fake.recipe.findFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        name: { equals: 'Chicken curry', mode: 'insensitive' },
      },
      select: { id: true },
    });
    expect(findOrCreateKind).not.toHaveBeenCalled();
    expect(fake.$transaction).not.toHaveBeenCalled();
  });

  it('escapes LIKE wildcards in the name check', async () => {
    await createRecipe(client, 'h', 'u', input({ name: '100% curry_x' }));

    expect(fake.recipe.findFirst.mock.calls[0][0].where.name.equals).toBe(
      '100\\% curry\\_x'
    );
  });

  it('answers a race on the name as a conflict', async () => {
    fake.$transaction.mockRejectedValue(uniqueViolation());

    await expect(createRecipe(client, 'h', 'u', input())).rejects.toEqual(
      new ShoppingConflictError('A recipe with this name already exists')
    );
  });

  it('writes the recipe and its ingredients in order', async () => {
    const id = await createRecipe(
      client,
      'h',
      'u',
      input({
        method: 'Fry.',
        ingredients: [
          { kindId: 'k1', quantity: 0.5, unit: 'KG' },
          { kindId: 'k2', note: 'to taste' },
        ],
      })
    );

    expect(id).toBe('r1');
    expect(tx.recipe.create).toHaveBeenCalledWith({
      data: {
        householdId: 'h',
        createdById: 'u',
        name: 'Chicken curry',
        servings: 2,
        method: 'Fry.',
      },
      select: { id: true },
    });
    expect(tx.recipeIngredient.createMany).toHaveBeenCalledWith({
      data: [
        {
          recipeId: 'r1',
          kindId: 'k1',
          quantity: 0.5,
          unit: 'KG',
          note: null,
          position: 0,
        },
        {
          recipeId: 'r1',
          kindId: 'k2',
          quantity: null,
          unit: null,
          note: 'to taste',
          position: 1,
        },
      ],
    });
  });
});

describe('replaceRecipe', () => {
  it("answers 404 when the recipe is not the household's", async () => {
    tx.recipe.updateMany.mockResolvedValue({ count: 0 });

    await expect(replaceRecipe(client, 'h', 'r1', input())).rejects.toEqual(
      new ShoppingNotFoundError('Recipe not found')
    );
    expect(tx.recipe.updateMany).toHaveBeenCalledWith({
      where: { id: 'r1', householdId: 'h' },
      data: { name: 'Chicken curry', servings: 2, method: null },
    });
    expect(tx.recipeIngredient.deleteMany).not.toHaveBeenCalled();
  });

  it("treats a rename onto another recipe's name as a conflict", async () => {
    fake.recipe.findFirst.mockResolvedValue({ id: 'other' });

    await expect(replaceRecipe(client, 'h', 'r1', input())).rejects.toEqual(
      new ShoppingConflictError('A recipe with this name already exists')
    );
    expect(fake.recipe.findFirst.mock.calls[0][0].where.id).toEqual({
      not: 'r1',
    });
  });

  it('swaps every ingredient inside one transaction', async () => {
    await replaceRecipe(client, 'h', 'r1', input());

    expect(fake.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.recipeIngredient.deleteMany).toHaveBeenCalledWith({
      where: { recipeId: 'r1' },
    });
    expect(tx.recipeIngredient.createMany.mock.calls[0][0].data).toEqual([
      {
        recipeId: 'r1',
        kindId: 'k1',
        quantity: 0.5,
        unit: 'KG',
        note: null,
        position: 0,
      },
    ]);
  });
});

describe('deleteRecipe', () => {
  it("deletes the household's recipe", async () => {
    fake.recipe.deleteMany.mockResolvedValue({ count: 1 });

    await deleteRecipe(client, 'h', 'r1');

    expect(fake.recipe.deleteMany).toHaveBeenCalledWith({
      where: { id: 'r1', householdId: 'h' },
    });
  });

  it('answers 404 when nothing matched', async () => {
    fake.recipe.deleteMany.mockResolvedValue({ count: 0 });

    await expect(deleteRecipe(client, 'h', 'r1')).rejects.toEqual(
      new ShoppingNotFoundError('Recipe not found')
    );
  });
});
