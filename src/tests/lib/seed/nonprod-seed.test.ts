import type { PrismaClient } from '@/generated/prisma';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  findOrCreateKind,
  createRecipe,
  replaceRecipe,
  recomputeAccountBalance,
} = vi.hoisted(() => ({
  findOrCreateKind: vi.fn(),
  createRecipe: vi.fn(),
  replaceRecipe: vi.fn(),
  recomputeAccountBalance: vi.fn(),
}));
vi.mock('@/lib/shopping/kinds', () => ({ findOrCreateKind }));
vi.mock('@/lib/recipes/recipes', () => ({ createRecipe, replaceRecipe }));
vi.mock('@/lib/transactions/balance', () => ({ recomputeAccountBalance }));

import {
  SEED_ACCOUNTS,
  SEED_LIST_ITEMS,
  SEED_RECIPES,
  SEED_TRANSACTIONS,
} from '@/lib/seed/seed-data';
import { seedNonprod } from '@/lib/seed/nonprod-seed';
import { updateAccountValidator } from '@/lib/validators/account.validator';
import { editTransactionValidator } from '@/lib/validators/transaction.validator';

const tx = { marker: 'tx' };
const fake = {
  household: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  productCategory: { findMany: vi.fn() },
  financialAccount: {
    upsert: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  transaction: {
    upsert: vi.fn(),
    findUnique: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    findMany: vi.fn(),
  },
  shoppingListItem: { findMany: vi.fn(), update: vi.fn(), create: vi.fn() },
  recipe: { findFirst: vi.fn() },
  $transaction: vi.fn(),
};
const client = fake as unknown as PrismaClient;
const today = new Date('2026-12-05T08:30:00Z');

beforeEach(() => {
  for (const group of Object.values(fake)) {
    if (typeof group === 'function') continue;
    for (const f of Object.values(group)) f.mockReset();
  }
  for (const f of [
    findOrCreateKind,
    createRecipe,
    replaceRecipe,
    recomputeAccountBalance,
    fake.$transaction,
  ]) {
    f.mockReset();
  }
  fake.household.findMany.mockResolvedValue([{ id: 'h' }]);
  fake.user.findMany.mockResolvedValue([{ id: 'author' }, { id: 'partner' }]);
  fake.productCategory.findMany.mockResolvedValue([
    { id: 'cat-fruit', name: 'Fruit & veg' },
    { id: 'cat-meat', name: 'Meat & fish' },
    { id: 'cat-dairy', name: 'Dairy & eggs' },
    { id: 'cat-bakery', name: 'Bakery' },
    { id: 'cat-pantry', name: 'Pantry' },
  ]);
  findOrCreateKind.mockImplementation(
    async (_client, _householdId, name: string) => ({ id: 'kind-' + name })
  );
  fake.shoppingListItem.findMany.mockResolvedValue([]);
  fake.transaction.findMany.mockResolvedValue([]);
  fake.financialAccount.findUnique.mockResolvedValue(null);
  fake.transaction.findUnique.mockResolvedValue(null);
  fake.recipe.findFirst.mockResolvedValue(null);
  fake.$transaction.mockImplementation(async (callback) => callback(tx));
});

describe('seedNonprod refuses', () => {
  it('without exactly one household', async () => {
    for (const households of [[], [{ id: 'a' }, { id: 'b' }]]) {
      fake.household.findMany.mockResolvedValue(households);
      await expect(seedNonprod(client, today)).rejects.toThrow(
        'Expected exactly one household'
      );
    }
    expect(fake.financialAccount.upsert).not.toHaveBeenCalled();
  });

  it('without a user in the household', async () => {
    fake.user.findMany.mockResolvedValue([]);
    await expect(seedNonprod(client, today)).rejects.toThrow(
      'No user in the household yet: sign in once first'
    );
    expect(fake.financialAccount.upsert).not.toHaveBeenCalled();
  });
});

describe('seedNonprod', () => {
  it('upserts the accounts and transactions by id', async () => {
    await seedNonprod(client, today);

    expect(fake.financialAccount.upsert).toHaveBeenCalledTimes(3);
    expect(fake.financialAccount.upsert.mock.calls[0][0]).toMatchObject({
      where: { id: 'cseedaccountcash' },
      create: {
        id: 'cseedaccountcash',
        householdId: 'h',
        userId: 'author',
        name: 'Cash (seed)',
        currency: 'EUR',
        type: 'CASH',
      },
    });
    expect(fake.transaction.upsert).toHaveBeenCalledTimes(12);
    const calls = fake.transaction.upsert.mock.calls.map(([args]) => args);
    expect(calls.map((args) => args.where.id)).toEqual(
      SEED_TRANSACTIONS.map((row) => row.id)
    );
    const first = calls[0];
    const seeded = SEED_TRANSACTIONS[0];
    const day = new Date(
      Date.UTC(2026, 11, 5 - seeded.daysAgo, 12)
    ).toISOString();
    expect(first.create.date.toISOString()).toBe(day);
    expect(first.update.date.toISOString()).toBe(day);
    const authors = calls.map((args) => args.create.userId);
    expect(authors.filter((id) => id === 'partner')).toHaveLength(3);
  });

  it("recomputes each seed account's balance in a transaction", async () => {
    await seedNonprod(client, today);

    expect(fake.$transaction).toHaveBeenCalledTimes(3);
    expect(recomputeAccountBalance.mock.calls).toEqual(
      SEED_ACCOUNTS.map((account) => [tx, account.id, 'h'])
    );
  });

  // A seed entry moved in the app goes back to its seed account; the
  // account it had moved to is recomputed as well.
  it('recomputes an account a seed entry had been moved to', async () => {
    fake.transaction.findMany.mockResolvedValue([
      { accountId: 'cseedaccountcash' },
      { accountId: 'other-account' },
    ]);
    await seedNonprod(client, today);

    expect(recomputeAccountBalance.mock.calls).toEqual([
      ...SEED_ACCOUNTS.map((account) => [tx, account.id, 'h']),
      [tx, 'other-account', 'h'],
    ]);
  });

  // The edit validators take cuids only.
  it('uses ids the edit validators accept', () => {
    for (const row of SEED_TRANSACTIONS) {
      expect(editTransactionValidator.safeParse({ id: row.id }).success).toBe(
        true
      );
    }
    for (const account of SEED_ACCOUNTS) {
      const result = updateAccountValidator.safeParse({ id: account.id });
      expect(
        result.error?.issues.filter((issue) => issue.path[0] === 'id') ?? []
      ).toEqual([]);
    }
  });

  it('renames rows still under the old ids, unless the new id exists', async () => {
    fake.transaction.findUnique.mockImplementation(async ({ where }) =>
      where.id === 'cseedtx02' ? { id: 'cseedtx02' } : null
    );
    await seedNonprod(client, today);

    expect(fake.financialAccount.updateMany).toHaveBeenCalledWith({
      where: { id: 'seed-account-cash' },
      data: { id: 'cseedaccountcash' },
    });
    expect(fake.transaction.updateMany).toHaveBeenCalledWith({
      where: { id: 'seed-tx-01' },
      data: { id: 'cseedtx01' },
    });
    expect(fake.transaction.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'seed-tx-02' } })
    );
    // Renamed before the moved-entry read and the upserts use the new ids.
    const renamed = fake.transaction.updateMany.mock.invocationCallOrder[0];
    expect(renamed).toBeLessThan(
      fake.transaction.findMany.mock.invocationCallOrder[0]
    );
    expect(renamed).toBeLessThan(
      fake.transaction.upsert.mock.invocationCallOrder[0]
    );
    // Renamed before the deletes: deleting first would drop every old row
    // (and, by cascade, anything else in the old accounts).
    const lastRename = Math.max(
      ...fake.financialAccount.updateMany.mock.invocationCallOrder,
      ...fake.transaction.updateMany.mock.invocationCallOrder.filter(
        (_order, i) => 'id' in fake.transaction.updateMany.mock.calls[i][0].data
      )
    );
    for (const deleted of [
      fake.transaction.deleteMany.mock.invocationCallOrder[0],
      fake.financialAccount.deleteMany.mock.invocationCallOrder[0],
    ]) {
      expect(lastRename).toBeLessThan(deleted);
    }
  });

  // An older checkout's seed ran after the new one: both ids exist.
  it('deletes old rows whose new id already exists, entries first', async () => {
    fake.financialAccount.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id,
    }));
    fake.transaction.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id,
    }));
    await seedNonprod(client, today);

    // Nothing is renamed when the new id exists.
    expect(fake.financialAccount.updateMany).not.toHaveBeenCalled();
    expect(fake.transaction.updateMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ data: { id: expect.any(String) } })
    );
    // What is left in an old account (an entry logged there by hand) moves
    // to the new one before the old account is deleted.
    const moves = fake.transaction.updateMany.mock.calls.map(([args]) => args);
    expect(moves).toEqual(
      SEED_ACCOUNTS.map((account) => ({
        where: {
          accountId: account.id.replace('cseedaccount', 'seed-account-'),
        },
        data: { accountId: account.id },
      }))
    );
    const lastMove = Math.max(
      ...fake.transaction.updateMany.mock.invocationCallOrder
    );
    expect(lastMove).toBeLessThan(
      fake.financialAccount.deleteMany.mock.invocationCallOrder[0]
    );

    expect(fake.transaction.deleteMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: SEED_TRANSACTIONS.map((row) =>
            row.id.replace('cseedtx', 'seed-tx-')
          ),
        },
      },
    });
    expect(fake.financialAccount.deleteMany).toHaveBeenCalledWith({
      where: {
        id: {
          in: ['seed-account-cash', 'seed-account-bank', 'seed-account-pln'],
        },
      },
    });
    expect(
      fake.transaction.deleteMany.mock.invocationCallOrder[0]
    ).toBeLessThan(
      fake.financialAccount.deleteMany.mock.invocationCallOrder[0]
    );
  });

  it('recomputes an account an old seed entry is deleted from', async () => {
    fake.financialAccount.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id,
    }));
    fake.transaction.findUnique.mockImplementation(async ({ where }) => ({
      id: where.id,
    }));
    fake.transaction.findMany.mockImplementation(async ({ where }) =>
      where.id.in.includes('seed-tx-03') ? [{ accountId: 'account-x' }] : []
    );
    await seedNonprod(client, today);

    // Read before the delete, which would leave nothing to read.
    expect(fake.transaction.findMany.mock.invocationCallOrder[0]).toBeLessThan(
      fake.transaction.deleteMany.mock.invocationCallOrder[0]
    );
    expect(recomputeAccountBalance.mock.calls).toEqual([
      ...SEED_ACCOUNTS.map((account) => [tx, account.id, 'h']),
      [tx, 'account-x', 'h'],
    ]);
  });

  it('finds or creates the kinds with their categories', async () => {
    await seedNonprod(client, today);

    expect(findOrCreateKind).toHaveBeenCalledWith(
      client,
      'h',
      'Chicken wings',
      'cat-meat'
    );
    expect(findOrCreateKind).toHaveBeenCalledWith(
      client,
      'h',
      'Bread',
      'cat-bakery'
    );
  });

  it('creates the missing list items, ticks as seeded', async () => {
    const report = await seedNonprod(client, today);

    const created = fake.shoppingListItem.create.mock.calls.map(
      ([args]) => args.data
    );
    expect(created).toHaveLength(SEED_LIST_ITEMS.length);
    expect(created.find((row) => row.clientId === 'seed:onions')).toMatchObject(
      {
        householdId: 'h',
        addedById: 'author',
        kindId: 'kind-Onions',
        checkedById: 'partner',
      }
    );
    expect(report.listItems).toEqual({
      created: SEED_LIST_ITEMS.length,
      reset: 0,
    });
    expect(report.partner).toBe(true);
  });

  it('without a partner, ticks only as the author and skips the partner row', async () => {
    fake.user.findMany.mockResolvedValue([{ id: 'author' }]);

    const report = await seedNonprod(client, today);

    const created = fake.shoppingListItem.create.mock.calls.map(
      ([args]) => args.data
    );
    expect(created.map((row) => row.clientId)).not.toContain('seed:onions');
    expect(
      created.every(
        (row) => row.checkedById == null || row.checkedById === 'author'
      )
    ).toBe(true);
    const authors = fake.transaction.upsert.mock.calls.map(
      ([args]) => args.create.userId
    );
    expect(new Set(authors)).toEqual(new Set(['author']));
    expect(report.partner).toBe(false);
  });

  it('resets a stored row on the list and replaces one a trip took', async () => {
    fake.shoppingListItem.findMany.mockResolvedValue([
      { id: 'i-milk', clientId: 'seed:milk', tripId: null },
      { id: 'i-bread', clientId: 'seed:bread', tripId: 't1' },
    ]);

    const report = await seedNonprod(client, today);

    expect(fake.shoppingListItem.findMany).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        clientId: { in: SEED_LIST_ITEMS.map((item) => 'seed:' + item.key) },
      },
      select: { id: true, clientId: true, tripId: true },
    });
    const updates = fake.shoppingListItem.update.mock.calls.map(
      ([args]) => args
    );
    expect(updates).toContainEqual({
      where: { id: 'i-bread' },
      data: { clientId: null },
    });
    const milk = updates.find((args) => args.where.id === 'i-milk');
    expect(milk.data).toMatchObject({
      kindId: 'kind-Milk',
      quantity: '2',
      unit: 'L',
      checkedAt: null,
      checkedById: null,
    });
    const createdIds = fake.shoppingListItem.create.mock.calls.map(
      ([args]) => args.data.clientId
    );
    expect(createdIds).toContain('seed:bread');
    expect(createdIds).not.toContain('seed:milk');
    expect(report.listItems).toEqual({
      created: SEED_LIST_ITEMS.length - 1,
      reset: 1,
    });
  });

  it('replaces a recipe found by name and creates the others', async () => {
    fake.recipe.findFirst.mockImplementation(async ({ where }) =>
      where.name.equals === 'Chicken curry (seed)' ? { id: 'r-curry' } : null
    );

    const report = await seedNonprod(client, today);

    expect(fake.recipe.findFirst).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        name: { equals: 'Chicken curry (seed)', mode: 'insensitive' },
      },
      select: { id: true },
    });
    expect(replaceRecipe).toHaveBeenCalledTimes(1);
    const [, householdId, id, input] = replaceRecipe.mock.calls[0];
    expect([householdId, id]).toEqual(['h', 'r-curry']);
    expect(input.servings).toBe(2);
    expect(input.ingredients[0]).toEqual({
      kindId: 'kind-Chicken wings',
      quantity: 0.5,
      unit: 'KG',
    });
    expect(createRecipe).toHaveBeenCalledTimes(SEED_RECIPES.length - 1);
    expect(createRecipe.mock.calls[0][2]).toBe('author');
    expect(report.recipes).toEqual({
      created: SEED_RECIPES.length - 1,
      replaced: 1,
    });
  });
});
