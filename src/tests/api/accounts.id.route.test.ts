import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma';

const {
  getAuthSession,
  findUnique,
  update,
  remove,
  lockAccountForBalanceWrite,
  getAccountNetTransactions,
  txFindUnique,
  txFindFirst,
  lockAccountForDelete,
  txDelete,
  txTransferDeleteMany,
  txCount,
} = vi.hoisted(() => ({
  txCount: vi.fn(),
  txTransferDeleteMany: vi.fn(),
  lockAccountForDelete: vi.fn(),
  txDelete: vi.fn(),
  getAuthSession: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  lockAccountForBalanceWrite: vi.fn(),
  getAccountNetTransactions: vi.fn(),
  txFindUnique: vi.fn(),
  txFindFirst: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  lockAccountForBalanceWrite,
  getAccountNetTransactions,
  lockAccountForDelete,
}));

const prisma = {
  financialAccount: { update, findUnique: txFindUnique, delete: txDelete },
  transaction: { findFirst: txFindFirst, count: txCount },
  transfer: { deleteMany: txTransferDeleteMany },
};
vi.mock('@/lib/db', () => ({
  db: {
    financialAccount: { findUnique, delete: remove },
    $transaction: (fn: (tx: typeof prisma) => unknown) => fn(prisma),
  },
}));

import { DELETE, GET, PUT } from '@/app/api/accounts/[id]/route';

const accountId = 'clh3am8ar0000qzrmn7q1d2k5';
const context = { params: Promise.resolve({ id: accountId }) };
const D = (value: string) => new Prisma.Decimal(value);

beforeEach(() => {
  vi.clearAllMocks();
  // The row read under the lock (type, balance, currency); tests override it.
  txFindUnique.mockResolvedValue({
    type: 'BANK_ACCOUNT',
    balance: D('0'),
    currency: 'EUR',
  });
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
});

describe('GET /api/accounts/[id]', () => {
  it('answers with balances as JSON numbers', async () => {
    findUnique.mockResolvedValue({
      id: accountId,
      balance: D('-12.30'),
      openingBalance: D('0'),
    });

    const response = await GET(
      new Request('http://localhost') as never,
      context
    );

    expect(await response.json()).toEqual({
      id: accountId,
      balance: -12.3,
      openingBalance: 0,
    });
  });
});

describe('PUT /api/accounts/[id] with a balance', () => {
  it('sets the opening balance to the new balance minus the net, in Decimal', async () => {
    findUnique.mockResolvedValue({ id: accountId });
    lockAccountForBalanceWrite.mockResolvedValue({
      id: accountId,
      openingBalance: D('0'),
    });
    getAccountNetTransactions.mockResolvedValue(D('0.1'));
    update.mockImplementation(async ({ data }) => ({ id: accountId, ...data }));

    const response = await PUT(
      new Request('http://localhost', {
        method: 'PUT',
        body: JSON.stringify({ balance: 0.3 }),
      }) as never,
      context
    );

    const { data } = update.mock.calls[0][0];
    expect(data.balance.toFixed(2)).toBe('0.30');
    expect(data.openingBalance.toFixed(2)).toBe('0.20');
    expect(await response.json()).toMatchObject({
      balance: 0.3,
      openingBalance: 0.2,
    });
  });
});

describe('PUT /api/accounts/[id] refusals', () => {
  const put = (body: unknown) =>
    PUT(
      new Request('http://localhost', {
        method: 'PUT',
        body: JSON.stringify(body),
      }) as never,
      context
    );

  // The stored type and balance are read under the account lock.
  const stored = (type: string, balance: string) => {
    findUnique.mockResolvedValue({ id: accountId, type });
    lockAccountForBalanceWrite.mockResolvedValue({
      id: accountId,
      openingBalance: D('0'),
    });
    txFindUnique.mockResolvedValue({
      type,
      balance: D(balance),
      currency: 'EUR',
    });
    getAccountNetTransactions.mockResolvedValue(D('0'));
    update.mockImplementation(async ({ data }) => ({ id: accountId, ...data }));
  };

  it.each(['CASH', 'PREPAID'])(
    'answers 400 to a negative balance alone on a stored %s account',
    async (type) => {
      stored(type, '10');

      const response = await put({ balance: -5 });

      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        details: 'Cash and prepaid accounts cannot have negative balances',
      });
      expect(update).not.toHaveBeenCalled();
    }
  );

  it.each(['CASH', 'PREPAID'])(
    'answers 400 to turning a negative account into %s by its type alone',
    async (type) => {
      stored('CREDIT_CARD', '-12.50');

      const response = await put({ type });

      expect(response.status).toBe(400);
      expect(lockAccountForBalanceWrite).toHaveBeenCalled();
      // The type and balance it checks are the row read under the lock.
      expect(
        lockAccountForBalanceWrite.mock.invocationCallOrder[0]
      ).toBeLessThan(txFindUnique.mock.invocationCallOrder[0]);
      expect(update).not.toHaveBeenCalled();
    }
  );

  it('accepts turning an account at or above zero into cash', async () => {
    stored('BANK_ACCOUNT', '0');

    expect((await put({ type: 'CASH' })).status).toBe(200);
    expect(update).toHaveBeenCalled();
  });

  it('accepts a rename of a cash account below zero, its type sent unchanged', async () => {
    stored('CASH', '-12.50');

    const response = await put({
      name: 'Pocket',
      type: 'CASH',
      currency: 'EUR',
    });

    expect(response.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: 'Pocket' }),
      })
    );
  });

  it('accepts a negative balance alone on a credit card', async () => {
    findUnique.mockResolvedValue({ id: accountId, type: 'CREDIT_CARD' });
    lockAccountForBalanceWrite.mockResolvedValue({
      id: accountId,
      openingBalance: D('0'),
    });
    getAccountNetTransactions.mockResolvedValue(D('0'));
    update.mockImplementation(async ({ data }) => ({ id: accountId, ...data }));

    expect((await put({ balance: -5 })).status).toBe(200);
  });

  it('answers 404 when a rename finds the account gone', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    findUnique.mockResolvedValue({ id: accountId, type: 'CASH' });
    update.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('No record was found', {
        code: 'P2025',
        clientVersion: 'test',
      })
    );

    const response = await put({ name: 'Wallet' });

    expect(response.status).toBe(404);
    // An expected refusal is not an error to log.
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it('logs an unexpected failure in production too and answers 500', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    findUnique.mockResolvedValue({ id: accountId, type: 'CASH' });
    update.mockRejectedValue(new Error('connection lost'));

    const response = await put({ name: 'Wallet' });

    expect(response.status).toBe(500);
    expect(error).toHaveBeenCalledWith(
      'Error updating account:',
      expect.any(Error)
    );
  });
});

describe('PUT /api/accounts/[id] with a currency', () => {
  const put = (body: unknown) =>
    PUT(
      new Request('http://localhost', {
        method: 'PUT',
        body: JSON.stringify(body),
      }) as never,
      context
    );

  beforeEach(() => {
    findUnique.mockResolvedValue({ id: accountId, currency: 'EUR' });
    lockAccountForBalanceWrite.mockResolvedValue({
      id: accountId,
      openingBalance: D('0'),
    });
    txFindUnique.mockResolvedValue({
      currency: 'EUR',
      type: 'BANK_ACCOUNT',
      balance: D('0'),
    });
    txFindFirst.mockResolvedValue({ id: 't1' });
    getAccountNetTransactions.mockResolvedValue(D('0'));
    update.mockImplementation(async ({ data }) => ({ id: accountId, ...data }));
  });

  it('answers 409 to a currency change on an account with entries', async () => {
    const response = await put({ currency: 'USD' });

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe(
      "This account has entries, so its currency can't change"
    );
    expect(update).not.toHaveBeenCalled();
  });

  it('checks the entries after taking the account lock', async () => {
    await put({ currency: 'USD' });

    expect(lockAccountForBalanceWrite.mock.invocationCallOrder[0]).toBeLessThan(
      txFindFirst.mock.invocationCallOrder[0]
    );
    expect(txFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountId, account: { householdId: 'household-1' } },
      })
    );
  });

  it('answers 409 when the stored row has entries though the form thought none', async () => {
    // The row read before the lock is stale: it already shows USD.
    findUnique.mockResolvedValue({ id: accountId, currency: 'USD' });

    const response = await put({ currency: 'USD' });

    expect(response.status).toBe(409);
    expect(update).not.toHaveBeenCalled();
  });

  it('accepts the stored currency with a rename', async () => {
    const response = await put({ name: 'Renamed', currency: 'EUR' });

    expect(response.status).toBe(200);
    expect(update.mock.calls[0][0].data).toEqual({
      name: 'Renamed',
      currency: 'EUR',
    });
  });

  it('changes the currency of an account with no entries', async () => {
    txFindFirst.mockResolvedValue(null);

    const response = await put({ currency: 'USD' });

    expect(response.status).toBe(200);
    expect(update.mock.calls[0][0].data.currency).toBe('USD');
  });

  it('takes the lock once for a balance and a currency', async () => {
    await put({ balance: 5, currency: 'EUR' });

    expect(lockAccountForBalanceWrite).toHaveBeenCalledTimes(1);
  });

  it('answers 404 when the account is gone by the lock', async () => {
    lockAccountForBalanceWrite.mockResolvedValue(null);

    const response = await put({ currency: 'USD' });

    expect(response.status).toBe(404);
    expect(update).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/accounts/[id]', () => {
  const del = (query = '?entries=0') =>
    DELETE(new Request(`http://localhost/${query}`) as never, context);

  beforeEach(() => {
    findUnique.mockResolvedValue({ id: accountId });
    txCount.mockResolvedValue(0);
  });

  it('answers 401 when signed out, whatever the query', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await del('')).status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it.each(['', '?entries=', '?entries=-1', '?entries=1.5', '?entries=two'])(
    'answers 400 without a whole number of entries (%j), reading nothing',
    async (query) => {
      const response = await del(query);

      expect(response.status).toBe(400);
      expect((await response.json()).error).toMatch(/reload/i);
      expect(findUnique).not.toHaveBeenCalled();
      expect(lockAccountForDelete).not.toHaveBeenCalled();
    }
  );

  it('deletes when the entries counted under the lock are the ones shown', async () => {
    lockAccountForDelete.mockResolvedValue(D('0.00'));
    txCount.mockResolvedValue(48);

    expect((await del('?entries=48')).status).toBe(204);
    expect(txCount).toHaveBeenCalledWith({
      where: { accountId, account: { householdId: 'household-1' } },
    });
    expect(lockAccountForDelete.mock.invocationCallOrder[0]).toBeLessThan(
      txCount.mock.invocationCallOrder[0]
    );
    expect(txCount.mock.invocationCallOrder[0]).toBeLessThan(
      txDelete.mock.invocationCallOrder[0]
    );
  });

  // Two entries that net to zero pass the balance check; fewer entries than
  // shown are refused as well.
  it.each([
    ['more', 0, 2],
    ['fewer', 3, 1],
  ])(
    'answers 409 with the count when there are %s entries than shown',
    async (_name, shown, counted) => {
      lockAccountForDelete.mockResolvedValue(D('0.00'));
      txCount.mockResolvedValue(counted);

      const response = await del(`?entries=${shown}`);

      expect(response.status).toBe(409);
      expect(await response.json()).toMatchObject({
        error: 'EntriesChanged',
        entryCount: counted,
      });
      expect(txDelete).not.toHaveBeenCalled();
      expect(txTransferDeleteMany).not.toHaveBeenCalled();
    }
  );

  it('deletes an account whose balance, read under the lock, is zero', async () => {
    lockAccountForDelete.mockResolvedValue(D('0.00'));

    expect((await del()).status).toBe(204);
    expect(lockAccountForDelete).toHaveBeenCalledWith(prisma, accountId);
    expect(txDelete).toHaveBeenCalledWith({ where: { id: accountId } });
    // Deleted inside the locked transaction, never outside it.
    expect(remove).not.toHaveBeenCalled();
    expect(lockAccountForDelete.mock.invocationCallOrder[0]).toBeLessThan(
      txDelete.mock.invocationCallOrder[0]
    );
  });

  it('deletes the transfers left with no side, in the same transaction', async () => {
    lockAccountForDelete.mockResolvedValue(D('0.00'));

    expect((await del()).status).toBe(204);
    // The delete's SetNull cascade cleared this account's sides; a transfer
    // whose other side was already gone has nothing left.
    expect(txTransferDeleteMany).toHaveBeenCalledWith({
      where: { householdId: 'household-1', outId: null, inId: null },
    });
    expect(txDelete.mock.invocationCallOrder[0]).toBeLessThan(
      txTransferDeleteMany.mock.invocationCallOrder[0]
    );
  });

  // An entry created or moved in before the lock shows in its balance.
  it('answers 409 with the locked balance as a number when it is not zero', async () => {
    lockAccountForDelete.mockResolvedValue(D('-0.01'));

    const response = await del();

    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({
      error: 'NonZeroBalance',
      balance: -0.01,
    });
    expect(txDelete).not.toHaveBeenCalled();
    expect(txTransferDeleteMany).not.toHaveBeenCalled();
  });

  it('names the balance, not the count, when both are off', async () => {
    lockAccountForDelete.mockResolvedValue(D('5.00'));
    txCount.mockResolvedValue(1);

    const response = await del('?entries=0');

    expect(response.status).toBe(409);
    expect((await response.json()).error).toBe('NonZeroBalance');
    expect(txDelete).not.toHaveBeenCalled();
  });

  it("answers 404 for another household's account without locking", async () => {
    findUnique.mockResolvedValue(null);

    expect((await del()).status).toBe(404);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: accountId, householdId: 'household-1' },
      select: { id: true },
    });
    expect(lockAccountForDelete).not.toHaveBeenCalled();
  });

  it('answers 404 when the account went before the lock', async () => {
    lockAccountForDelete.mockResolvedValue(null);

    expect((await del()).status).toBe(404);
    expect(txDelete).not.toHaveBeenCalled();
  });
});

// A failed assertion must not leave production env or a muted console.error
// to the tests after it.
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});
