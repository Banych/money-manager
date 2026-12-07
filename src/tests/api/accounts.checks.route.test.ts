import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, TransactionType } from '@/generated/prisma';

const {
  getAuthSession,
  lockAccountForBalanceWrite,
  findUnique,
  update,
  groupBy,
  create,
  findFirst,
  findMany,
} = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  lockAccountForBalanceWrite: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  groupBy: vi.fn(),
  create: vi.fn(),
  findFirst: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  // Only the lock is replaced: the sums and the opening-balance arithmetic
  // run for real against the fake client's groupBy.
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  lockAccountForBalanceWrite,
}));

const tx = {
  financialAccount: { findUnique, update },
  transaction: { groupBy },
  accountCheck: { create },
};
vi.mock('@/lib/db', () => ({
  db: {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
    financialAccount: { findFirst },
    accountCheck: { findMany },
  },
}));

import { GET, POST } from '@/app/api/accounts/[id]/checks/route';

const D = (value: string | number) => new Prisma.Decimal(value);
const accountId = 'account-1';
const params = { params: Promise.resolve({ id: accountId }) };

const post = (body: unknown) =>
  POST(
    new Request(`http://localhost/api/accounts/${accountId}/checks`, {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
    params
  );
const get = () =>
  GET(new Request(`http://localhost/api/accounts/${accountId}/checks`), params);

/** One groupBy answer: income and expense sums. */
const sums = (income: string | null, expense: string | null) => [
  { type: TransactionType.INCOME, _sum: { amount: income && D(income) } },
  { type: TransactionType.EXPENSE, _sum: { amount: expense && D(expense) } },
];

function stored(balance: string) {
  findUnique.mockResolvedValue({ balance: D(balance), currency: 'EUR' });
}

beforeEach(() => {
  vi.clearAllMocks();
  getAuthSession.mockResolvedValue({
    user: { id: 'user-1', householdId: 'household-1' },
  });
  lockAccountForBalanceWrite.mockResolvedValue({
    id: accountId,
    openingBalance: D(0),
  });
  create.mockImplementation(async ({ data }) => ({
    id: 'check-1',
    ...data,
    user: { name: 'Vlad Banykin', email: 'v@example.com' },
  }));
});

describe('the checks route signed out', () => {
  it('answers 401 to GET and POST', async () => {
    getAuthSession.mockResolvedValue(null);

    expect((await get()).status).toBe(401);
    expect((await post({ bankBalance: 1 })).status).toBe(401);
    expect(create).not.toHaveBeenCalled();
  });
});

describe('POST /api/accounts/[id]/checks', () => {
  it("answers 404 for another household's account, writing nothing", async () => {
    lockAccountForBalanceWrite.mockResolvedValue(null);

    const response = await post({ bankBalance: 10, setBalance: true });

    expect(response.status).toBe(404);
    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      tx,
      accountId,
      'household-1'
    );
    expect(update).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ['a figure past the limit', { bankBalance: 1_000_000_000.01 }],
    ['a missing figure', {}],
    ['a figure as text', { bankBalance: '10' }],
    ['malformed JSON', '{not json'],
  ])('answers 400 to %s', async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(lockAccountForBalanceWrite).not.toHaveBeenCalled();
  });

  it('records a match with the app figure worked out by the server', async () => {
    stored('549.27');
    groupBy.mockResolvedValueOnce([]);

    const response = await post({ bankBalance: 549.27, appBalance: 1 });

    expect(response.status).toBe(201);
    const json = await response.json();
    expect(json).toMatchObject({
      bankBalance: 549.27,
      appBalance: 549.27,
      difference: 0,
      currency: 'EUR',
      by: 'Vlad',
    });
    const data = create.mock.calls[0][0].data;
    expect(data.appBalance.toFixed(2)).toBe('549.27');
    expect(data).toMatchObject({
      householdId: 'household-1',
      accountId,
      userId: 'user-1',
    });
    expect(update).not.toHaveBeenCalled();
  });

  it('locks the account for a plain check too', async () => {
    stored('10.00');
    groupBy.mockResolvedValue([]);

    await post({ bankBalance: 10 });

    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      tx,
      accountId,
      'household-1'
    );
    expect(lockAccountForBalanceWrite.mock.invocationCallOrder[0]).toBeLessThan(
      findUnique.mock.invocationCallOrder[0]
    );
  });

  it('records a mismatch with its difference in Decimal', async () => {
    stored('546.07');
    groupBy.mockResolvedValueOnce([]);

    const json = await (await post({ bankBalance: 549.27 })).json();

    expect(json.appBalance).toBe(546.07);
    expect(json.difference).toBe(3.2);
  });

  it('leaves out an entry dated later', async () => {
    stored('110.00');
    groupBy.mockResolvedValueOnce(sums('10.00', null));

    const json = await (await post({ bankBalance: 100 })).json();

    expect(groupBy.mock.calls[0][0].where.date.gt).toBeInstanceOf(Date);
    expect(json.appBalance).toBe(100);
    expect(json.difference).toBe(0);
  });

  it('sets the balance with a future entry, and records the match', async () => {
    stored('110.00');
    groupBy
      .mockResolvedValueOnce(sums('10.00', null)) // dated later
      .mockResolvedValueOnce(sums('40.10', '5.00')); // every entry: 35.10

    const json = await (
      await post({ bankBalance: 549.27, setBalance: true })
    ).json();

    const data = update.mock.calls[0][0].data;
    expect(update.mock.calls[0][0].where).toEqual({
      id: accountId,
      householdId: 'household-1',
    });
    expect(data.balance.toFixed(2)).toBe('559.27');
    expect(data.openingBalance.toFixed(2)).toBe('524.17');
    expect(json.appBalance).toBe(549.27);
    expect(json.difference).toBe(0);
  });

  it('takes the lock before reading the balance and the sums', async () => {
    stored('10.00');
    groupBy.mockResolvedValue([]);

    await post({ bankBalance: 10, setBalance: true });

    const lock = lockAccountForBalanceWrite.mock.invocationCallOrder[0];
    expect(lock).toBeLessThan(findUnique.mock.invocationCallOrder[0]);
    expect(lock).toBeLessThan(groupBy.mock.invocationCallOrder[0]);
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(
      create.mock.invocationCallOrder[0]
    );
  });
});

describe('GET /api/accounts/[id]/checks', () => {
  it("answers 404 for another household's account", async () => {
    findFirst.mockResolvedValue(null);

    expect((await get()).status).toBe(404);
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: accountId, householdId: 'household-1' },
      select: { id: true },
    });
    expect(findMany).not.toHaveBeenCalled();
  });

  it('lists newest first, capped at 20, as numbers', async () => {
    findFirst.mockResolvedValue({ id: accountId });
    findMany.mockResolvedValue([
      {
        id: 'check-2',
        checkedAt: new Date('2026-12-09T10:00:00Z'),
        bankBalance: D('549.27'),
        appBalance: D('546.07'),
        currency: 'EUR',
        user: { name: null, email: 'partner@example.com' },
      },
    ]);

    const response = await get();

    expect(response.status).toBe(200);
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { accountId, householdId: 'household-1' },
        orderBy: [{ checkedAt: 'desc' }, { id: 'desc' }],
        take: 20,
      })
    );
    expect(await response.json()).toEqual([
      {
        id: 'check-2',
        checkedAt: '2026-12-09T10:00:00.000Z',
        bankBalance: 549.27,
        appBalance: 546.07,
        difference: 3.2,
        currency: 'EUR',
        by: 'partner',
      },
    ]);
  });
});
