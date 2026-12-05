import { Prisma } from '@/generated/prisma';
import {
  ShoppingConflictError,
  ShoppingInvalidError,
  ShoppingNotFoundError,
} from '@/lib/shopping/errors';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { recomputeAccountBalance, lockTransactionForWrite, findOrCreateShop } =
  vi.hoisted(() => ({
    recomputeAccountBalance: vi.fn(),
    lockTransactionForWrite: vi.fn(),
    findOrCreateShop: vi.fn(),
  }));

vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  recomputeAccountBalance,
  lockTransactionForWrite,
}));
vi.mock('@/lib/shopping/shops', () => ({ findOrCreateShop }));

import { finishTrip, undoTrip, type TripClient } from '@/lib/shopping/trips';

const fn = () => vi.fn();
const tx = {
  financialAccount: { findFirst: fn() },
  transaction: { create: fn(), findUnique: fn() },
  shoppingTrip: { create: fn(), findFirst: fn(), delete: fn() },
  shoppingListItem: { updateMany: fn(), findMany: fn() },
  product: { createMany: fn(), findMany: fn() },
  purchaseLine: { createMany: fn(), count: fn() },
  $queryRaw: fn(),
  $executeRaw: fn(),
};
const db = {
  shop: { findFirst: fn() },
  shoppingTrip: { findFirst: fn() },
  $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) =>
    callback(tx)
  ),
} as unknown as TripClient & {
  shoppingTrip: { findFirst: ReturnType<typeof vi.fn> };
};
const dbMock = db as unknown as {
  shop: { findFirst: ReturnType<typeof vi.fn> };
  shoppingTrip: { findFirst: ReturnType<typeof vi.fn> };
  $transaction: ReturnType<typeof vi.fn>;
};

const now = new Date().toISOString();
const base = { householdId: 'h', userId: 'me' };
const logPayment = {
  mode: 'log' as const,
  accountId: 'acc-1',
  amount: 847.505,
  date: now,
};

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

beforeEach(() => {
  for (const model of Object.values(tx)) {
    if (typeof model === 'function') model.mockReset();
    else for (const m of Object.values(model)) m.mockReset();
  }
  dbMock.shop.findFirst.mockReset();
  dbMock.shoppingTrip.findFirst.mockReset();
  dbMock.$transaction.mockClear();
  recomputeAccountBalance.mockReset();
  lockTransactionForWrite.mockReset();
  findOrCreateShop.mockReset();

  findOrCreateShop.mockResolvedValue({ id: 'shop-1', name: 'Lidl' });
  tx.financialAccount.findFirst.mockResolvedValue({ id: 'acc-1' });
  tx.transaction.create.mockResolvedValue({ id: 'tx-1' });
  tx.shoppingTrip.create.mockResolvedValue({ id: 'trip-1' });
  tx.shoppingListItem.updateMany.mockResolvedValue({ count: 2 });
  tx.shoppingListItem.findMany.mockResolvedValue([
    {
      id: 'item-1',
      kindId: 'kind-1',
      productId: 'prod-1',
      quantity: new Prisma.Decimal('1.5'),
      unit: 'KG',
    },
    {
      id: 'item-2',
      kindId: 'kind-2',
      productId: null,
      quantity: null,
      unit: null,
    },
  ]);
  tx.product.findMany.mockResolvedValue([{ id: 'unspec-2', kindId: 'kind-2' }]);
});

describe('finishTrip, logging the payment', () => {
  it('logs the expense like POST /api/transactions and recomputes the balance', async () => {
    const result = await finishTrip(db, {
      ...base,
      input: { shopName: 'Lidl', payment: logPayment },
    });

    expect(result).toEqual({ tripId: 'trip-1', created: true });
    expect(findOrCreateShop).toHaveBeenCalledWith(db, 'h', 'Lidl');
    expect(tx.financialAccount.findFirst).toHaveBeenCalledWith({
      where: { id: 'acc-1', householdId: 'h' },
      select: { id: true },
    });
    expect(tx.transaction.create).toHaveBeenCalledWith({
      data: {
        amount: 847.51,
        date: new Date(now),
        type: 'EXPENSE',
        category: 'Food & Groceries',
        description: 'Lidl',
        accountId: 'acc-1',
        userId: 'me',
      },
    });
    expect(recomputeAccountBalance).toHaveBeenCalledWith(tx, 'acc-1', 'h');
  });

  it("moves only the finisher's ticked items and makes one line each", async () => {
    await finishTrip(db, {
      ...base,
      input: { shopName: 'Lidl', payment: logPayment },
    });

    expect(tx.shoppingTrip.create).toHaveBeenCalledWith({
      data: {
        householdId: 'h',
        shopId: 'shop-1',
        transactionId: 'tx-1',
        createdById: 'me',
        clientId: undefined,
      },
    });
    expect(tx.shoppingListItem.updateMany).toHaveBeenCalledWith({
      where: {
        householdId: 'h',
        tripId: null,
        checkedById: 'me',
        checkedAt: { not: null },
      },
      data: { tripId: 'trip-1' },
    });
    expect(tx.purchaseLine.createMany).toHaveBeenCalledWith({
      data: [
        {
          householdId: 'h',
          tripId: 'trip-1',
          productId: 'prod-1',
          listItemId: 'item-1',
          quantity: new Prisma.Decimal('1.5'),
          unit: 'KG',
        },
        {
          householdId: 'h',
          tripId: 'trip-1',
          productId: 'unspec-2',
          listItemId: 'item-2',
          quantity: null,
          unit: null,
        },
      ],
    });
  });

  it('links each moved row to its receipt line', async () => {
    tx.$executeRaw.mockClear();

    await finishTrip(db, {
      ...base,
      input: { shopName: 'Lidl', payment: logPayment },
    });

    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    const [strings, ...values] = tx.$executeRaw.mock.calls[0];
    expect((strings as string[]).join('?')).toMatch(
      /UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId" = pl\."id"[\s\S]*FROM "PurchaseLine" pl[\s\S]*pl\."tripId" = \?[\s\S]*pl\."listItemId" = li\."id"/
    );
    expect(values).toEqual(['trip-1']);
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeGreaterThan(
      tx.purchaseLine.createMany.mock.invocationCallOrder.at(-1)!
    );
  });

  it('rolls back when nothing is ticked', async () => {
    tx.shoppingListItem.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      finishTrip(db, {
        ...base,
        input: { shopName: 'Lidl', payment: logPayment },
      })
    ).rejects.toEqual(new ShoppingConflictError('Nothing ticked'));
    expect(tx.purchaseLine.createMany).not.toHaveBeenCalled();
  });

  it("refuses another household's account", async () => {
    tx.financialAccount.findFirst.mockResolvedValue(null);

    await expect(
      finishTrip(db, {
        ...base,
        input: { shopName: 'Lidl', payment: logPayment },
      })
    ).rejects.toEqual(new ShoppingNotFoundError('Account not found'));
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it("refuses another household's shop id", async () => {
    dbMock.shop.findFirst.mockResolvedValue(null);

    await expect(
      finishTrip(db, {
        ...base,
        input: { shopId: 'shop-x', payment: logPayment },
      })
    ).rejects.toEqual(new ShoppingNotFoundError('Shop not found'));
    expect(dbMock.$transaction).not.toHaveBeenCalled();
  });
});

describe('finishTrip, attaching an expense', () => {
  const attach = { mode: 'attach' as const, transactionId: 'tx-9' };

  beforeEach(() => {
    dbMock.shop.findFirst.mockResolvedValue({ id: 'shop-1', name: 'Lidl' });
    lockTransactionForWrite.mockResolvedValue({
      id: 'tx-9',
      accountId: 'acc-1',
    });
    tx.transaction.findUnique.mockResolvedValue({
      type: 'EXPENSE',
      shoppingTrip: null,
    });
  });

  it('locks the expense, logs nothing and links the trip to it', async () => {
    await finishTrip(db, {
      ...base,
      input: { shopId: 'shop-1', payment: attach },
    });

    expect(lockTransactionForWrite).toHaveBeenCalledWith(tx, 'tx-9', 'h');
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
    expect(tx.shoppingTrip.create.mock.calls[0][0].data.transactionId).toBe(
      'tx-9'
    );
  });

  it("refuses another household's or a missing expense", async () => {
    lockTransactionForWrite.mockResolvedValue(null);

    await expect(
      finishTrip(db, { ...base, input: { shopId: 'shop-1', payment: attach } })
    ).rejects.toEqual(new ShoppingNotFoundError('Expense not found'));
  });

  it('refuses an income', async () => {
    tx.transaction.findUnique.mockResolvedValue({
      type: 'INCOME',
      shoppingTrip: null,
    });

    await expect(
      finishTrip(db, { ...base, input: { shopId: 'shop-1', payment: attach } })
    ).rejects.toEqual(
      new ShoppingInvalidError('Only an expense can pay for a trip')
    );
  });

  it('refuses an expense another trip already has', async () => {
    tx.transaction.findUnique.mockResolvedValue({
      type: 'EXPENSE',
      shoppingTrip: { id: 'trip-0' },
    });

    await expect(
      finishTrip(db, { ...base, input: { shopId: 'shop-1', payment: attach } })
    ).rejects.toEqual(new ShoppingConflictError('Already attached'));
    expect(tx.shoppingTrip.create).not.toHaveBeenCalled();
  });

  it('answers Already attached when a concurrent finish wins the unique index', async () => {
    tx.shoppingTrip.create.mockRejectedValue(uniqueViolation());

    await expect(
      finishTrip(db, { ...base, input: { shopId: 'shop-1', payment: attach } })
    ).rejects.toEqual(new ShoppingConflictError('Already attached'));
  });
});

describe('finishTrip with a clientId', () => {
  it('answers the stored trip for a known clientId and writes nothing', async () => {
    dbMock.shoppingTrip.findFirst.mockResolvedValue({ id: 'trip-0' });

    const result = await finishTrip(db, {
      ...base,
      input: { clientId: 'c-1', shopName: 'Lidl', payment: logPayment },
    });

    expect(result).toEqual({ tripId: 'trip-0', created: false });
    expect(dbMock.shoppingTrip.findFirst).toHaveBeenCalledWith({
      where: { householdId: 'h', clientId: 'c-1' },
      select: { id: true },
    });
    expect(dbMock.$transaction).not.toHaveBeenCalled();
  });

  it('answers the stored trip when a concurrent resend wins', async () => {
    dbMock.shoppingTrip.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'trip-0' });
    tx.shoppingTrip.create.mockRejectedValue(uniqueViolation());

    const result = await finishTrip(db, {
      ...base,
      input: { clientId: 'c-1', shopName: 'Lidl', payment: logPayment },
    });

    expect(result).toEqual({ tripId: 'trip-0', created: false });
  });
});

describe('undoTrip', () => {
  beforeEach(() => {
    tx.$queryRaw.mockResolvedValue([{ id: 'trip-1' }]);
    tx.purchaseLine.count.mockResolvedValue(0);
  });

  it('puts the items back unticked and deletes the trip, keeping the expense', async () => {
    await undoTrip(db, 'h', 'trip-1');

    expect(tx.shoppingListItem.updateMany).toHaveBeenCalledWith({
      where: { tripId: 'trip-1' },
      data: { tripId: null, checkedAt: null, checkedById: null },
    });
    expect(tx.shoppingTrip.delete).toHaveBeenCalledWith({
      where: { id: 'trip-1' },
    });
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('refuses a trip with a price entered', async () => {
    tx.purchaseLine.count.mockResolvedValue(1);

    await expect(undoTrip(db, 'h', 'trip-1')).rejects.toEqual(
      new ShoppingConflictError('Prices entered')
    );
    expect(tx.shoppingTrip.delete).not.toHaveBeenCalled();
    expect(tx.purchaseLine.count).toHaveBeenCalledWith({
      where: { tripId: 'trip-1', price: { not: null } },
    });
  });

  it("refuses another household's trip", async () => {
    tx.$queryRaw.mockResolvedValue([]);

    await expect(undoTrip(db, 'h', 'trip-x')).rejects.toEqual(
      new ShoppingNotFoundError('Trip not found')
    );
  });
});
