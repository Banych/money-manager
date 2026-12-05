import { Prisma, type PrismaClient } from '@/generated/prisma';
import { shoppingListItemInclude } from '@/lib/queries/shopping';
import { ShoppingNotFoundError } from '@/lib/shopping/errors';
import { addRecipeToListValidator } from '@/lib/validators/recipe.validator';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { addRecipeToList } from '@/lib/recipes/add-to-list';

const fake = {
  recipe: { findFirst: vi.fn() },
  productKind: { findMany: vi.fn() },
  shoppingListItem: { findMany: vi.fn(), createMany: vi.fn() },
};
const client = fake as unknown as PrismaClient;

const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('failed', {
    code,
    clientVersion: 'test',
  });

const input = addRecipeToListValidator.parse({
  items: [
    { clientId: 'c1', kindId: 'k1', quantity: 1, unit: 'KG' },
    { clientId: 'c2', kindId: 'k2' },
  ],
});

/** Stored rows by clientId, as the read-back finds them. */
let stored: { id: string; clientId: string }[] = [];

beforeEach(() => {
  for (const group of Object.values(fake)) {
    for (const f of Object.values(group)) f.mockReset();
  }
  stored = [];
  fake.recipe.findFirst.mockResolvedValue({ id: 'r1' });
  fake.productKind.findMany.mockImplementation(async ({ where }) =>
    where.id.in.map((id: string) => ({ id }))
  );
  fake.shoppingListItem.findMany.mockImplementation(async () => [...stored]);
  fake.shoppingListItem.createMany.mockImplementation(async ({ data }) => {
    // Stored in reverse, so the result's order must come from the request.
    stored = [
      ...data.map((row: { clientId: string }) => ({
        id: 'id-' + row.clientId,
        clientId: row.clientId,
      })),
      ...stored,
    ].reverse();
    return { count: data.length };
  });
});

describe('addRecipeToListValidator', () => {
  const row = (n: number) => ({ clientId: 'c' + n, kindId: 'k' + n });

  it('takes 1 to 100 rows', () => {
    expect(
      addRecipeToListValidator.safeParse({ items: [] }).error?.issues[0].message
    ).toBe('Tick at least one item');
    const many = Array.from({ length: 101 }, (_, n) => row(n));
    expect(
      addRecipeToListValidator.safeParse({ items: many }).error?.issues[0]
        .message
    ).toBe('At most 100 items');
  });

  it('wants a quantity with its unit', () => {
    const result = addRecipeToListValidator.safeParse({
      items: [{ ...row(1), quantity: 1 }],
    });
    expect(result.error?.issues[0].message).toBe(
      'Give a quantity with its unit'
    );
  });

  it('refuses the same kind twice and the same client id twice', () => {
    expect(
      addRecipeToListValidator.safeParse({
        items: [row(1), { ...row(2), kindId: 'k1' }],
      }).error?.issues[0].message
    ).toBe('Each kind can be added once');
    expect(
      addRecipeToListValidator.safeParse({
        items: [row(1), { ...row(2), clientId: 'c1' }],
      }).error?.issues[0].message
    ).toBe('Each row needs its own client id');
  });

  it('refuses a client id over 64 characters', () => {
    expect(
      addRecipeToListValidator.safeParse({
        items: [{ ...row(1), clientId: 'x'.repeat(65) }],
      }).success
    ).toBe(false);
  });
});

describe('addRecipeToList', () => {
  it('answers 404 for a recipe outside the household', async () => {
    fake.recipe.findFirst.mockResolvedValue(null);

    await expect(
      addRecipeToList(client, 'h', 'u', 'r1', input)
    ).rejects.toEqual(new ShoppingNotFoundError('Recipe not found'));
    expect(fake.recipe.findFirst).toHaveBeenCalledWith({
      where: { id: 'r1', householdId: 'h' },
      select: { id: true },
    });
    expect(fake.shoppingListItem.createMany).not.toHaveBeenCalled();
  });

  it('answers 404 for a kind outside the household', async () => {
    fake.productKind.findMany.mockResolvedValue([{ id: 'k1' }]);

    await expect(
      addRecipeToList(client, 'h', 'u', 'r1', input)
    ).rejects.toEqual(new ShoppingNotFoundError('Kind not found'));
    expect(fake.productKind.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['k1', 'k2'] }, householdId: 'h' },
      select: { id: true },
    });
    expect(fake.shoppingListItem.createMany).not.toHaveBeenCalled();
  });

  it('creates every row with the recipe, kind, amount and author', async () => {
    const result = await addRecipeToList(client, 'h', 'u', 'r1', input);

    expect(fake.shoppingListItem.createMany).toHaveBeenCalledWith({
      data: [
        {
          householdId: 'h',
          addedById: 'u',
          recipeId: 'r1',
          kindId: 'k1',
          quantity: 1,
          unit: 'KG',
          clientId: 'c1',
        },
        {
          householdId: 'h',
          addedById: 'u',
          recipeId: 'r1',
          kindId: 'k2',
          quantity: null,
          unit: null,
          clientId: 'c2',
        },
      ],
    });
    expect(fake.shoppingListItem.findMany).toHaveBeenLastCalledWith({
      where: { householdId: 'h', clientId: { in: ['c1', 'c2'] } },
      include: shoppingListItemInclude,
    });
    expect(result).toEqual({
      created: true,
      rows: [
        { id: 'id-c1', clientId: 'c1' },
        { id: 'id-c2', clientId: 'c2' },
      ],
    });
  });

  it('answers the stored rows for a repeat', async () => {
    stored = [
      { id: 'b', clientId: 'c2' },
      { id: 'a', clientId: 'c1' },
    ];

    const result = await addRecipeToList(client, 'h', 'u', 'r1', input);

    expect(fake.shoppingListItem.createMany).not.toHaveBeenCalled();
    expect(result).toEqual({
      created: false,
      rows: [
        { id: 'a', clientId: 'c1' },
        { id: 'b', clientId: 'c2' },
      ],
    });
  });

  it('creates only the rows not stored yet', async () => {
    stored = [{ id: 'a', clientId: 'c1' }];

    const result = await addRecipeToList(client, 'h', 'u', 'r1', input);

    const { data } = fake.shoppingListItem.createMany.mock.calls[0][0];
    expect(data.map((row: { clientId: string }) => row.clientId)).toEqual([
      'c2',
    ]);
    expect(result.created).toBe(true);
    expect(result.rows.map((row) => row.clientId)).toEqual(['c1', 'c2']);
  });

  it('reads again after a concurrent repeat won the insert', async () => {
    fake.shoppingListItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: 'a', clientId: 'c1' },
        { id: 'b', clientId: 'c2' },
      ]);
    fake.shoppingListItem.createMany.mockRejectedValue(prismaError('P2002'));

    const result = await addRecipeToList(client, 'h', 'u', 'r1', input);
    expect(result.created).toBe(false);
    expect(result.rows.map((row) => row.id)).toEqual(['a', 'b']);
  });

  it('rethrows the unique violation when the re-read misses a row', async () => {
    const error = prismaError('P2002');
    fake.shoppingListItem.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'a', clientId: 'c1' }]);
    fake.shoppingListItem.createMany.mockRejectedValue(error);

    await expect(addRecipeToList(client, 'h', 'u', 'r1', input)).rejects.toBe(
      error
    );
  });

  it('answers 404 when the recipe goes before the insert', async () => {
    fake.shoppingListItem.createMany.mockRejectedValue(prismaError('P2003'));

    await expect(
      addRecipeToList(client, 'h', 'u', 'r1', input)
    ).rejects.toEqual(new ShoppingNotFoundError('Recipe not found'));
  });
});
