import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma } from '@/generated/prisma';

const {
  getAuthSession,
  findUnique,
  update,
  remove,
  lockAccountForBalanceWrite,
  getAccountNetTransactions,
} = vi.hoisted(() => ({
  getAuthSession: vi.fn(),
  findUnique: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  lockAccountForBalanceWrite: vi.fn(),
  getAccountNetTransactions: vi.fn(),
}));

vi.mock('@/lib/auth', () => ({ getAuthSession }));
vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  lockAccountForBalanceWrite,
  getAccountNetTransactions,
}));

const prisma = { financialAccount: { update } };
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

describe('DELETE /api/accounts/[id]', () => {
  const del = () => DELETE(new Request('http://localhost') as never, context);

  it('deletes an account whose Decimal balance is zero', async () => {
    findUnique.mockResolvedValue({ id: accountId, balance: D('0.00') });

    expect((await del()).status).toBe(204);
    expect(remove).toHaveBeenCalledWith({ where: { id: accountId } });
  });

  it('answers 409 with the balance as a number when it is not zero', async () => {
    findUnique.mockResolvedValue({ id: accountId, balance: D('-0.01') });

    const response = await del();

    expect(response.status).toBe(409);
    expect((await response.json()).balance).toBe(-0.01);
    expect(remove).not.toHaveBeenCalled();
  });
});
