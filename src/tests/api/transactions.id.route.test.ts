import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  getAuthSession,
  findFirst,
  update,
  findMany,
  lockAccountForBalanceWrite,
  recomputeAccountBalance,
  calls,
} = vi.hoisted(() => {
  const calls: string[] = [];
  return {
    calls,
    getAuthSession: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    findMany: vi.fn(),
    lockAccountForBalanceWrite: vi.fn(),
    recomputeAccountBalance: vi.fn(),
  };
});

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/transactions/balance', () => ({
  lockAccountForBalanceWrite,
  recomputeAccountBalance,
}));

const prisma = {
  transaction: { findFirst, update },
  financialAccount: { findMany },
};
vi.mock('@/lib/db', () => ({
  db: {
    $transaction: (fn: (tx: typeof prisma) => unknown) => fn(prisma),
  },
}));

import { PUT } from '@/app/api/transactions/[id]/route';

const transactionId = 'clh3am8ar0000qzrmn7q1d2k5';

const existing = {
  id: transactionId,
  userId: 'user-1',
  accountId: 'acc-b',
  amount: 10,
  description: 'Lunch',
  category: 'Food',
  type: 'EXPENSE',
  date: new Date('2026-11-01T12:00:00.000Z'),
};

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
  getAuthSession.mockResolvedValue({ user: { id: 'user-1' } });
  findFirst.mockResolvedValue(existing);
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
      'user-1'
    );
  });

  it('moves the transaction and recomputes both accounts', async () => {
    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(200);
    expect(update.mock.calls[0][0].data.accountId).toBe('acc-a');
    // Both accounts are locked in id order before the write, so two moves in
    // opposite directions cannot deadlock.
    expect(calls).toEqual([
      'lock:acc-a',
      'lock:acc-b',
      'update',
      'recompute:acc-a',
      'recompute:acc-b',
    ]);
    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      prisma,
      'acc-a',
      'user-1'
    );
  });

  it("updates only the signed-in user's transaction", async () => {
    await putJson({ amount: 12 });

    expect(update.mock.calls[0][0].where).toEqual({
      id: transactionId,
      userId: 'user-1',
    });
  });

  it('takes the transaction id from the path, not the body', async () => {
    // Not a cuid: it fails validation if the body's id is the one checked.
    const response = await putJson({ id: 'not-a-cuid', amount: 12 });

    expect(response.status).toBe(200);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: transactionId, userId: 'user-1' },
    });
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
    findFirst.mockResolvedValue(null);

    const response = await putJson({ accountId: 'acc-a' });

    expect(response.status).toBe(404);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: transactionId, userId: 'user-1' },
    });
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
