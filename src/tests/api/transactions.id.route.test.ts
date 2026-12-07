import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getAuthSession,
  lockTransactionForWrite,
  update,
  remove,
  findMany,
  lockAccountForBalanceWrite,
  recomputeAccountBalance,
  findFirst,
  tripFind,
  transferFind,
  calls,
} = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    getAuthSession: vi.fn(),
    lockTransactionForWrite: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    findMany: vi.fn(),
    lockAccountForBalanceWrite: vi.fn(),
    recomputeAccountBalance: vi.fn(),
    findFirst: vi.fn(),
    tripFind: vi.fn(),
    transferFind: vi.fn(),
  };
});

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  // roundToCents stays real; the locks and the recompute are spied on.
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  lockTransactionForWrite,
  lockAccountForBalanceWrite,
  recomputeAccountBalance,
}));

const prisma = {
  transaction: { update, delete: remove },
  financialAccount: { findMany },
  shoppingTrip: { findFirst: tripFind },
  transfer: { findFirst: transferFind },
};
vi.mock('@/lib/db', () => ({
  db: {
    $transaction: (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    transaction: { findFirst },
  },
}));

import { Prisma } from '@/generated/prisma';

import { DELETE, GET, PUT } from '@/app/api/transactions/[id]/route';

const transactionId = 'clh3am8ar0000qzrmn7q1d2k5';

const existing = { id: transactionId, accountId: 'acc-b' };

const put = (body: string) =>
  PUT(
    new Request(`http://localhost/api/transactions/${transactionId}`, {
      method: 'PUT',
      body,
    }) as never,
    { params: Promise.resolve({ id: transactionId }) }
  );

const putJson = (body: unknown) => put(JSON.stringify(body));

beforeEach(() => {
  vi.clearAllMocks();
  calls.length = 0;
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  lockTransactionForWrite.mockImplementation(async () => {
    calls.push('lock:tx');
    return existing;
  });
  remove.mockImplementation(async () => {
    calls.push('delete');
  });
  update.mockImplementation(async ({ data }) => {
    calls.push('update');
    return { ...existing, ...data };
  });
  lockAccountForBalanceWrite.mockImplementation(async (_tx, accountId) => {
    calls.push(`lock:${accountId}`);
    return { id: accountId, openingBalance: 0 };
  });
  recomputeAccountBalance.mockImplementation(async (_tx, accountId) => {
    calls.push(`recompute:${accountId}`);
  });
  findMany.mockResolvedValue([
    { id: 'acc-a', currency: 'EUR' },
    { id: 'acc-b', currency: 'EUR' },
  ]);
  tripFind.mockResolvedValue(null);
  transferFind.mockResolvedValue(null);
});

describe('a transfer side through the entry routes', () => {
  const del = () =>
    DELETE(
      new Request(`http://localhost/api/transactions/${transactionId}`, {
        method: 'DELETE',
      }) as never,
      { params: Promise.resolve({ id: transactionId }) }
    );

  beforeEach(() => {
    transferFind.mockImplementation(async () => {
      calls.push('check:transfer');
      return { id: 't1' };
    });
  });

  it.each([
    ['an amount', { amount: 5 }],
    ['a move', { accountId: 'acc-a' }],
    ['a type', { type: 'INCOME' }],
    ['a note', { description: 'x' }],
  ])(
    'answers 409 TransferSide to %s, checked under the row lock',
    async (_what, body) => {
      const response = await putJson(body);

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: 'TransferSide',
        transferId: 't1',
      });
      expect(transferFind).toHaveBeenCalledWith({
        where: { OR: [{ outId: transactionId }, { inId: transactionId }] },
        select: { id: true },
      });
      expect(calls).toEqual(['lock:tx', 'check:transfer']);
      expect(update).not.toHaveBeenCalled();
      expect(recomputeAccountBalance).not.toHaveBeenCalled();
    }
  );

  it('answers 409 TransferSide to a delete, deleting nothing', async () => {
    const response = await del();

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({
      error: 'TransferSide',
      transferId: 't1',
    });
    expect(calls).toEqual(['lock:tx', 'check:transfer']);
    expect(remove).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });
});

describe('PUT /api/transactions/[id]', () => {
  it('clears the description and category when sent empty', async () => {
    const response = await putJson({ description: '', category: '' });

    expect(response.status).toBe(200);
    const { data } = update.mock.calls[0][0];
    expect(data.description).toBeNull();
    expect(data.category).toBeNull();
  });

  it('keeps fields that are not sent', async () => {
    await putJson({ amount: 12 });

    const { data } = update.mock.calls[0][0];
    expect(data.amount).toBe(12);
    expect(data.description).toBeUndefined();
    expect(data.category).toBeUndefined();
    expect(data.accountId).toBeUndefined();
    expect(recomputeAccountBalance).toHaveBeenCalledTimes(1);
    expect(recomputeAccountBalance).toHaveBeenCalledWith(
      prisma,
      'acc-b',
      'household-1'
    );
  });

  it('moves the transaction and recomputes both accounts', async () => {
    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(200);
    expect(update.mock.calls[0][0].data.accountId).toBe('acc-a');
    // The transaction row first, then both accounts in id order, so a move
    // cannot deadlock with an edit or delete of the same transaction, nor with
    // a move in the opposite direction.
    expect(calls).toEqual([
      'lock:tx',
      'lock:acc-a',
      'lock:acc-b',
      'update',
      'recompute:acc-a',
      'recompute:acc-b',
    ]);
    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      prisma,
      'acc-a',
      'household-1'
    );
  });

  it("updates the household's locked transaction by id, keeping its author", async () => {
    await putJson({ amount: 12 });

    expect(update.mock.calls[0][0].where).toEqual({ id: transactionId });
    // The response replaces the cached details, so it carries the author.
    expect(update.mock.calls[0][0].include.user).toEqual({
      select: { name: true, email: true },
    });
    expect(update.mock.calls[0][0].data.userId).toBeUndefined();
  });

  it('takes the transaction id from the path, not the body', async () => {
    // Not a cuid: it fails validation if the body's id is the one checked.
    const response = await putJson({ id: 'not-a-cuid', amount: 12 });

    expect(response.status).toBe(200);
    expect(lockTransactionForWrite).toHaveBeenCalledWith(
      prisma,
      transactionId,
      'household-1'
    );
    expect(update.mock.calls[0][0].where.id).toBe(transactionId);
  });

  it("answers 404 for an account that isn't the user's", async () => {
    lockAccountForBalanceWrite.mockImplementation(async (_tx, accountId) =>
      accountId === 'acc-a' ? null : { id: accountId, openingBalance: 0 }
    );

    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'Account not found' });
    expect(update).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });

  it('answers 404 for a foreign account that sorts after the source', async () => {
    lockAccountForBalanceWrite.mockImplementation(async (_tx, accountId) =>
      accountId === 'acc-c' ? null : { id: accountId, openingBalance: 0 }
    );

    const response = await putJson({ accountId: 'acc-c' });

    expect(response.status).toBe(404);
    expect(update).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });

  it('answers 400 for a move to an account in another currency', async () => {
    findMany.mockResolvedValue([
      { id: 'acc-a', currency: 'USD' },
      { id: 'acc-b', currency: 'EUR' },
    ]);

    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(
      'Cannot move a transaction to an account in another currency'
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('treats the same account id as no move', async () => {
    await putJson({ accountId: 'acc-b' });

    expect(lockAccountForBalanceWrite).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0].data.accountId).toBeUndefined();
    expect(recomputeAccountBalance).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a transaction that isn't the user's", async () => {
    lockTransactionForWrite.mockResolvedValue(null);

    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(404);
    expect(lockAccountForBalanceWrite).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it('answers 400 for a future date', async () => {
    const response = await putJson({
      date: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    });

    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('answers 400 to a malformed JSON body', async () => {
    const response = await put('{not json');

    expect(response.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('answers 401 when signed out', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await putJson({ amount: 1 })).status).toBe(401);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('PUT /api/transactions/[id] on a shopping trip', () => {
  it('refuses to make an expense that pays for a trip an income', async () => {
    tripFind.mockResolvedValue({ id: 'trip-1' });

    const response = await putJson({ type: 'INCOME' });

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe(
      'This expense pays for a shopping trip, so it stays an expense'
    );
    expect(tripFind).toHaveBeenCalledWith({
      where: { transactionId: transactionId },
      select: { id: true },
    });
    // Checked under the transaction's lock, before anything is written.
    expect(calls).toEqual(['lock:tx']);
    expect(update).not.toHaveBeenCalled();
  });

  it('lets a trip expense be edited otherwise', async () => {
    tripFind.mockResolvedValue({ id: 'trip-1' });

    expect((await putJson({ amount: 20, type: 'EXPENSE' })).status).toBe(200);
  });

  it('makes an expense with no trip an income as before', async () => {
    expect((await putJson({ type: 'INCOME' })).status).toBe(200);
    expect(update.mock.calls[0][0].data.type).toBe('INCOME');
  });
});

describe('DELETE /api/transactions/[id]', () => {
  const del = () =>
    DELETE(
      new Request(`http://localhost/api/transactions/${transactionId}`, {
        method: 'DELETE',
      }) as never,
      { params: Promise.resolve({ id: transactionId }) }
    );

  it('locks the transaction, deletes it and recomputes its account', async () => {
    const response = await del();

    expect(response.status).toBe(200);
    expect(lockTransactionForWrite).toHaveBeenCalledWith(
      prisma,
      transactionId,
      'household-1'
    );
    expect(calls).toEqual(['lock:tx', 'delete', 'recompute:acc-b']);
    expect(remove).toHaveBeenCalledWith({
      where: { id: transactionId },
    });
  });

  it("answers 404 for a transaction that isn't the user's", async () => {
    lockTransactionForWrite.mockResolvedValue(null);

    const response = await del();

    expect(response.status).toBe(404);
    expect(remove).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });
});

describe('PUT /api/transactions/[id] money', () => {
  it('rounds the amount to cents before writing', async () => {
    await putJson({ amount: 12.345 });
    expect(update.mock.calls[0][0].data.amount).toBe(12.35);
  });

  it('answers with the amount as a JSON number', async () => {
    update.mockImplementation(async () => ({
      ...existing,
      amount: new Prisma.Decimal('12.30'),
      account: { id: 'acc-b', name: 'Wallet', currency: 'EUR' },
    }));
    const response = await putJson({ amount: 12.3 });
    expect(response.status).toBe(200);
    expect((await response.json()).amount).toBe(12.3);
  });
});

describe('GET /api/transactions/[id]', () => {
  const get = () =>
    GET(
      new Request(
        `http://localhost/api/transactions/${transactionId}`
      ) as never,
      { params: Promise.resolve({ id: transactionId }) }
    );

  it("returns the household's transaction with its account and author", async () => {
    findFirst.mockResolvedValue({
      id: transactionId,
      amount: new Prisma.Decimal('12.30'),
      account: { id: 'acc-b', name: 'Cash', currency: 'EUR' },
      user: { name: null, email: 'partner@example.com' },
    });

    const response = await get();

    expect(response.status).toBe(200);
    // The details page's cache is refilled from this response.
    expect(findFirst).toHaveBeenCalledWith({
      where: {
        id: transactionId,
        account: { householdId: 'household-1' },
      },
      include: {
        account: { select: { id: true, name: true, currency: true } },
        user: { select: { name: true, email: true } },
      },
    });
    const body = await response.json();
    expect(body.amount).toBe(12.3);
    expect(body.account.name).toBe('Cash');
    expect(body.user.email).toBe('partner@example.com');
  });

  it('answers 404 for a transaction outside the household', async () => {
    findFirst.mockResolvedValue(null);
    expect((await get()).status).toBe(404);
  });
});

describe('unexpected errors on /api/transactions/[id]', () => {
  it('logs a failed update and delete, answering 500 without the text', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    lockTransactionForWrite.mockRejectedValue(new Error('connection reset'));

    const updated = await putJson({ amount: 5 });
    const deleted = await DELETE(
      new Request(
        `http://localhost/api/transactions/${transactionId}`
      ) as never,
      { params: Promise.resolve({ id: transactionId }) }
    );

    expect(updated.status).toBe(500);
    expect(deleted.status).toBe(500);
    expect(JSON.stringify(await updated.json())).not.toContain('connection');
    expect(error).toHaveBeenCalledTimes(2);
    error.mockRestore();
  });
});
