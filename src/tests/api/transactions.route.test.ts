import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma';

const {
  getAuthSession,
  lockAccountForBalanceWrite,
  create,
  findMany,
  count,
  groupBy,
  accountFindMany,
  findUnique,
  recomputeAccountBalance,
} = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  lockAccountForBalanceWrite: vi.fn(),
  create: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  groupBy: vi.fn(),
  accountFindMany: vi.fn(),
  findUnique: vi.fn(),
  recomputeAccountBalance: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/time-zone-server', () => ({
  getRequestTimeZone: async () => 'Europe/Berlin',
}));
vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  recomputeAccountBalance,
  lockAccountForBalanceWrite,
}));

// The client the transaction callback gets. No findUnique here on purpose:
// a resend re-read after a unique violation must run on db, outside the
// aborted transaction, and would fail against this client.
const prisma = {
  transaction: { create },
};
vi.mock('@/lib/db', () => ({
  db: {
    $transaction: (fn: (tx: typeof prisma) => unknown) => fn(prisma),
    transaction: { findMany, count, groupBy, findUnique },
    financialAccount: { findMany: accountFindMany },
  },
}));

import { GET, POST } from '@/app/api/transactions/route';

const accountId = 'clh3am8ar0000qzrmn7q1d2k5';

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/transactions', {
      method: 'POST',
      body: JSON.stringify(body),
    }) as never
  );

beforeEach(() => {
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  lockAccountForBalanceWrite.mockResolvedValue({
    id: accountId,
    openingBalance: new Prisma.Decimal('0'),
  });
  create.mockImplementation(async ({ data }) => ({ id: 't1', ...data }));
  findMany.mockResolvedValue([]);
  count.mockResolvedValue(0);
  groupBy.mockResolvedValue([]);
  accountFindMany.mockResolvedValue([]);
  findUnique.mockResolvedValue(null);
});

describe('POST /api/transactions', () => {
  const body = {
    accountId,
    amount: 12.5,
    type: 'EXPENSE',
    date: '2026-12-01T10:00:00.000Z',
  };

  it('checks the account against the household and records the author', async () => {
    const response = await post(body);

    expect(response.status).toBe(201);
    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      prisma,
      accountId,
      'household-1'
    );
    expect(create.mock.calls[0][0].data).toMatchObject({
      accountId,
      userId: 'user-1',
    });
    expect(recomputeAccountBalance).toHaveBeenCalledWith(
      prisma,
      accountId,
      'household-1'
    );
  });

  it('locks the account before inserting the entry', async () => {
    await post(body);

    // The same lock a currency change takes (PUT /api/accounts/[id]), so
    // that check cannot miss this entry while it is uncommitted.
    expect(lockAccountForBalanceWrite.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0]
    );
  });

  it('answers 404 for an account of another household', async () => {
    lockAccountForBalanceWrite.mockResolvedValue(null);

    const response = await post(body);

    expect(response.status).toBe(404);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /api/transactions with a clientId', () => {
  const clientId = '6f1c2a9e-3d4b-4c5d-8e7f-0a1b2c3d4e5f';
  const body = {
    accountId,
    amount: 12.5,
    type: 'EXPENSE',
    date: '2026-12-01T10:00:00.000Z',
    clientId,
  };
  const stored = {
    id: 't-stored',
    amount: new Prisma.Decimal('12.50'),
    type: 'EXPENSE',
    accountId,
    userId: 'user-1',
    clientId,
  };
  const lookup = {
    where: { userId_clientId: { userId: 'user-1', clientId } },
  };
  const uniqueViolation = () =>
    new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
      code: 'P2002',
      clientVersion: 'test',
    });

  it("stores a new id with the entry, looked up by the session's user", async () => {
    const response = await post(body);

    expect(response.status).toBe(201);
    expect(findUnique).toHaveBeenCalledWith(lookup);
    expect(create.mock.calls[0][0].data).toMatchObject({
      clientId,
      userId: 'user-1',
    });
  });

  it('answers a resend with the stored entry and writes nothing', async () => {
    findUnique.mockResolvedValue(stored);

    const response = await post(body);

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.id).toBe('t-stored');
    expect(json.amount).toBe(12.5);
    expect(lockAccountForBalanceWrite).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });

  it('answers a racing resend with the entry the other send stored', async () => {
    findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(stored);
    create.mockRejectedValue(uniqueViolation());

    const response = await post(body);

    expect(response.status).toBe(200);
    expect((await response.json()).id).toBe('t-stored');
    // Read again on db after the failed create: inside the aborted
    // transaction Postgres would refuse it.
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(findUnique).toHaveBeenLastCalledWith(lookup);
    expect(findUnique.mock.invocationCallOrder[1]).toBeGreaterThan(
      create.mock.invocationCallOrder[0]
    );
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });

  it('answers 500 when the unique violation has no stored entry behind it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(uniqueViolation());

    const response = await post(body);

    expect(response.status).toBe(500);
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('does not look up an entry sent without an id', async () => {
    const { clientId: _clientId, ...withoutId } = body;

    const response = await post(withoutId);

    expect(response.status).toBe(201);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('answers 400 to an empty id', async () => {
    const response = await post({ ...body, clientId: '' });

    expect(response.status).toBe(400);
    expect(findUnique).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('does not re-read after a unique violation on an entry sent without an id', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(uniqueViolation());
    const { clientId: _clientId, ...withoutId } = body;

    const response = await post(withoutId);

    expect(response.status).toBe(500);
    expect(findUnique).not.toHaveBeenCalled();
    error.mockRestore();
  });

  // A commit slower than Prisma's time limit fails although it was saved.
  it('answers an entry saved despite an error with the stored one, logging it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection lost');
    findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce(stored);
    create.mockRejectedValue(error);

    const response = await post(body);

    expect(response.status).toBe(200);
    const json = await response.json();
    expect(json.id).toBe('t-stored');
    expect(json.amount).toBe(12.5);
    expect(findUnique).toHaveBeenLastCalledWith(lookup);
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
    log.mockRestore();
  });

  it('answers 500 after an error with nothing stored', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(new Error('connection lost'));

    const response = await post(body);

    expect(response.status).toBe(500);
    expect(findUnique).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it('answers 500, logging the first error, when the re-read fails too', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection lost');
    findUnique
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('no connection'));
    create.mockRejectedValue(error);

    const response = await post(body);

    expect(response.status).toBe(500);
    expect(log).toHaveBeenCalledWith(expect.any(String), error);
    log.mockRestore();
  });

  it('keeps a 404 for an account that is gone', async () => {
    lockAccountForBalanceWrite.mockResolvedValue(null);

    expect((await post(body)).status).toBe(404);
  });
});

describe('POST /api/transactions errors', () => {
  const body = {
    accountId,
    amount: 12.5,
    type: 'EXPENSE',
    date: new Date().toISOString(),
  };

  it('answers 400 to a malformed JSON body', async () => {
    const response = await POST(
      new Request('http://localhost/api/transactions', {
        method: 'POST',
        body: '{not json',
      }) as never
    );

    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Invalid JSON in request body');
    expect(create).not.toHaveBeenCalled();
  });

  it('answers 500 without the error text, and logs it', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    create.mockRejectedValue(new Error('Invalid prisma.transaction.create()'));

    const response = await post(body);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: 'Failed to create transaction',
    });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });
});

describe('GET /api/transactions', () => {
  it("filters like the monthly report's category link", async () => {
    const from = '2026-12-01T00:00:00.000Z';
    const to = '2026-12-31T23:59:59.999Z';
    const query = new URLSearchParams({
      type: 'EXPENSE',
      category: 'Shopping',
      currency: 'USD',
      from,
      to,
    });

    const response = await GET(
      new Request(`http://localhost/api/transactions?${query}`) as never
    );

    expect(response.status).toBe(200);
    // getCategoryTotals' where plus the link's type, category and currency:
    // the client's later pages and refetches must match the report's total.
    expect(findMany.mock.calls[0][0].where).toEqual({
      account: { householdId: 'household-1', currency: 'USD' },
      type: 'EXPENSE',
      category: 'Shopping',
      date: { gte: new Date(from), lte: new Date(to) },
      transferOut: { is: null },
      transferIn: { is: null },
    });
  });

  it('filters like the monthly report\'s "No category" link', async () => {
    const from = '2026-12-01T00:00:00.000Z';
    const to = '2026-12-31T23:59:59.999Z';
    const query = new URLSearchParams({
      type: 'INCOME',
      uncategorized: '1',
      currency: 'EUR',
      from,
      to,
    });

    const response = await GET(
      new Request(`http://localhost/api/transactions?${query}`) as never
    );

    expect(response.status).toBe(200);
    // getCategoryTotals' where plus the link's type, currency and the
    // empty category the report's "No category" row sums.
    const where = {
      account: { householdId: 'household-1', currency: 'EUR' },
      type: 'INCOME',
      OR: [{ category: null }, { category: '' }],
      date: { gte: new Date(from), lte: new Date(to) },
      transferOut: { is: null },
      transferIn: { is: null },
    };
    expect(findMany.mock.calls[0][0].where).toEqual(where);
    // The list's total, summed under the same where.
    expect(groupBy.mock.calls[0][0].where).toEqual(where);
  });

  it("answers the first page with the whole list's totals", async () => {
    groupBy.mockResolvedValue([
      {
        accountId: 'a1',
        type: 'EXPENSE',
        _sum: { amount: new Prisma.Decimal('12.30') },
        _count: { _all: 2 },
      },
    ]);
    accountFindMany.mockResolvedValue([{ id: 'a1', currency: 'EUR' }]);

    const first = await GET(
      new Request('http://localhost/api/transactions?type=EXPENSE') as never
    );
    const second = await GET(
      new Request(
        'http://localhost/api/transactions?type=EXPENSE&page=2'
      ) as never
    );

    expect((await first.json()).totals).toEqual({
      count: 2,
      currencies: [{ currency: 'EUR', expenses: 12.3, income: 0, count: 2 }],
    });
    expect(await second.json()).not.toHaveProperty('totals');
    expect(groupBy).toHaveBeenCalledTimes(1);
  });

  it("narrows to one account, keeping the session's household", async () => {
    const response = await GET(
      new Request(
        'http://localhost/api/transactions?accountId=a1&householdId=other'
      ) as never
    );

    expect(response.status).toBe(200);
    // The household comes from the session, never the query.
    expect(findMany.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'household-1' },
    });
    // The account page shows no list total, so none is read.
    expect(groupBy).not.toHaveBeenCalled();
  });

  it('answers 400 for an empty currency', async () => {
    const response = await GET(
      new Request('http://localhost/api/transactions?currency=') as never
    );

    expect(response.status).toBe(400);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("lists the household's transactions through their account", async () => {
    const response = await GET(
      new Request('http://localhost/api/transactions') as never
    );

    expect(response.status).toBe(200);
    expect(findMany.mock.calls[0][0].where).toEqual({
      account: { householdId: 'household-1' },
    });
    // The author's name and email, for the list item.
    expect(findMany.mock.calls[0][0].include.user).toEqual({
      select: { name: true, email: true },
    });
    // Spending shows the total line only while filtered.
    expect(groupBy).not.toHaveBeenCalled();
  });

  it("adds each listed day's total, split in the phone's zone", async () => {
    const account = { id: 'a1', name: 'Card', currency: 'EUR', type: 'BANK' };
    findMany
      .mockResolvedValueOnce([
        {
          id: 't1',
          amount: new Prisma.Decimal('3.00'),
          type: 'EXPENSE',
          date: new Date('2026-11-30T23:30:00.000Z'),
          account,
        },
      ])
      .mockResolvedValueOnce([
        {
          amount: new Prisma.Decimal('3.00'),
          type: 'EXPENSE',
          date: new Date('2026-11-30T23:30:00.000Z'),
          account: { currency: 'EUR' },
        },
      ]);
    count.mockResolvedValue(1);

    const response = await GET(
      new Request('http://localhost/api/transactions?type=EXPENSE') as never
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    // 00:30 on 1 December in Berlin.
    expect(body.days).toEqual([
      { day: '2026-12-01', currency: 'EUR', expenses: 3, income: 0 },
    ]);
    expect(body.data[0].amount).toBe(3);
    expect(findMany.mock.calls[1][0].where.AND[0]).toEqual(
      findMany.mock.calls[0][0].where
    );
  });
});
