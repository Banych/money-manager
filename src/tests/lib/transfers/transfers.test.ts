import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';

const {
  lockAccountForBalanceWrite,
  lockTransactionForWrite,
  recomputeAccountBalance,
} = vi.hoisted(() => ({
  lockAccountForBalanceWrite: vi.fn(),
  lockTransactionForWrite: vi.fn(),
  recomputeAccountBalance: vi.fn(),
}));

vi.mock('@/lib/transactions/balance', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/balance')>()),
  lockAccountForBalanceWrite,
  lockTransactionForWrite,
  recomputeAccountBalance,
}));

import {
  createTransfer,
  deleteTransfer,
  TransferChangedError,
  TransferInvalidError,
  TransferNotFoundError,
  updateTransfer,
} from '@/lib/transfers/transfers';

const D = (value: string | number) => new Prisma.Decimal(value);
const householdId = 'h1';
const userId = 'u1';

/** What the fake database holds for one test. */
interface State {
  /** Account id → currency; a missing account's lock returns null. */
  currencies: Record<string, string>;
  /** Entry id → account id; a missing entry's lock returns null. */
  sides: Record<string, string>;
  /** The Transfer row read unlocked, or null (not the household's). */
  transfer: { outId: string | null; inId: string | null } | null;
  /** The Transfer row under its lock; undefined means as read, null gone. */
  lockedTransfer?: { outId: string | null; inId: string | null } | null;
}

let state: State;
let calls: string[];

function sideRow(id: string, data: Record<string, unknown>) {
  return {
    id,
    amount: D(data.amount as number),
    date: data.date as Date,
    description: (data.description as string | null) ?? null,
    accountId: data.accountId as string,
    account: {
      name: `Account ${data.accountId as string}`,
      currency: state.currencies[data.accountId as string],
    },
  };
}

function fake() {
  let n = 0;
  const created: Record<string, Record<string, unknown>> = {};
  const tx = {
    $queryRaw: vi.fn(async () => {
      calls.push('lock transfer');
      const row =
        state.lockedTransfer === undefined
          ? state.transfer
          : state.lockedTransfer;
      return row ? [row] : [];
    }),
    financialAccount: {
      findMany: vi.fn(
        async ({ where }: { where: { id: { in: string[] } } }) => {
          calls.push('read currencies');
          return where.id.in
            .filter((id) => id in state.currencies)
            .map((id) => ({ id, currency: state.currencies[id] }));
        }
      ),
    },
    transaction: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        calls.push(`create ${data.type as string}`);
        const id = `side-${++n}`;
        created[id] = data;
        return { id };
      }),
      update: vi.fn(
        async ({
          where,
        }: {
          where: { id: string };
          data: Record<string, unknown>;
        }) => {
          calls.push(`update ${where.id}`);
          return {};
        }
      ),
      delete: vi.fn(async ({ where }: { where: { id: string } }) => {
        calls.push(`delete ${where.id}`);
        return {};
      }),
    },
    transfer: {
      findFirst: vi.fn(async (_args: unknown) => {
        calls.push('read transfer');
        return state.transfer;
      }),
      create: vi.fn(
        async ({ data }: { data: { outId: string; inId: string } }) => {
          calls.push('create transfer');
          return {
            id: 'tr1',
            user: { name: 'Vlad Banykin', email: 'v@example.com' },
            outSide: sideRow(data.outId, created[data.outId]),
            inSide: sideRow(data.inId, created[data.inId]),
          };
        }
      ),
      findUnique: vi.fn(async () => ({
        id: 'tr1',
        user: { name: 'Vlad Banykin', email: 'v@example.com' },
        outSide: null,
        inSide: sideRow('in-1', {
          amount: 1,
          date: new Date('2026-12-05T10:00:00.000Z'),
          accountId: 'b2',
        }),
      })),
      delete: vi.fn(async () => {
        calls.push('delete transfer');
        return {};
      }),
    },
  };
  const db = {
    $transaction: (fn: (client: typeof tx) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  return { tx, db };
}

beforeEach(() => {
  vi.clearAllMocks();
  calls = [];
  state = {
    currencies: { a1: 'EUR', b2: 'EUR' },
    sides: { 'out-1': 'b2', 'in-1': 'a1' },
    transfer: { outId: 'out-1', inId: 'in-1' },
  };
  lockAccountForBalanceWrite.mockImplementation(
    async (_tx: unknown, id: string) => {
      calls.push(`lock account ${id}`);
      return id in state.currencies ? { id, openingBalance: D(0) } : null;
    }
  );
  lockTransactionForWrite.mockImplementation(
    async (_tx: unknown, id: string) => {
      calls.push(`lock side ${id}`);
      return id in state.sides ? { id, accountId: state.sides[id] } : null;
    }
  );
  recomputeAccountBalance.mockImplementation(
    async (_tx: unknown, id: string) => {
      calls.push(`recompute ${id}`);
    }
  );
});

const date = '2026-12-05T10:00:00.000Z';
const createInput = (over: Record<string, unknown> = {}) => ({
  fromAccountId: 'b2',
  toAccountId: 'a1',
  amount: 100,
  date,
  ...over,
});

describe('createTransfer', () => {
  it('locks both accounts in id order, then reads their currencies', async () => {
    const { db } = fake();
    await createTransfer(db, { householdId, userId, input: createInput() });
    expect(calls.slice(0, 3)).toEqual([
      'lock account a1',
      'lock account b2',
      'read currencies',
    ]);
    expect(lockAccountForBalanceWrite).toHaveBeenCalledWith(
      expect.anything(),
      'a1',
      householdId
    );
  });

  it('writes an expense on from and an income on to, then links them', async () => {
    const { db, tx } = fake();
    const result = await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ description: 'Top up' }),
    });

    const [out, inn] = tx.transaction.create.mock.calls.map(
      ([arg]) => arg.data
    );
    expect(out).toEqual({
      amount: 100,
      type: TransactionType.EXPENSE,
      category: null,
      description: 'Top up',
      date: new Date(date),
      accountId: 'b2',
      userId,
    });
    expect(inn).toEqual({
      ...out,
      type: TransactionType.INCOME,
      accountId: 'a1',
    });
    expect(tx.transfer.create.mock.calls[0][0].data).toEqual({
      householdId,
      userId,
      outId: 'side-1',
      inId: 'side-2',
    });
    expect(calls.slice(3)).toEqual([
      'create EXPENSE',
      'create INCOME',
      'create transfer',
      'recompute a1',
      'recompute b2',
    ]);
    expect(result).toMatchObject({
      id: 'tr1',
      date,
      description: 'Top up',
      by: 'Vlad',
      out: { transactionId: 'side-1', accountId: 'b2', amount: 100 },
      in: { transactionId: 'side-2', accountId: 'a1', amount: 100 },
    });
  });

  it('keeps the clientId on the outgoing side only', async () => {
    const { db, tx } = fake();
    await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ clientId: 'c1' }),
    });
    const [out, inn] = tx.transaction.create.mock.calls.map(
      ([arg]) => arg.data
    );
    expect(out.clientId).toBe('c1');
    // The same id twice would break the unique rule per author.
    expect(inn).not.toHaveProperty('clientId');
  });

  it('rounds the amount to cents', async () => {
    const { db, tx } = fake();
    await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ amount: 10.005 }),
    });
    expect(tx.transaction.create.mock.calls[0][0].data.amount).toBe(10.01);
  });

  it('refuses a different received amount in one currency', async () => {
    const { db, tx } = fake();
    await expect(
      createTransfer(db, {
        householdId,
        userId,
        input: createInput({ receivedAmount: 99 }),
      })
    ).rejects.toBeInstanceOf(TransferInvalidError);
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('takes the same received amount in one currency', async () => {
    const { db, tx } = fake();
    await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ receivedAmount: 100 }),
    });
    expect(tx.transaction.create).toHaveBeenCalledTimes(2);
  });

  it('compares the two amounts after rounding to cents', async () => {
    const { db, tx } = fake();
    await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ amount: 100.001, receivedAmount: 100 }),
    });
    expect(tx.transaction.create).toHaveBeenCalledTimes(2);
  });

  it('asks for the amount received across currencies', async () => {
    state.currencies = { a1: 'PLN', b2: 'EUR' };
    const { db, tx } = fake();
    await expect(
      createTransfer(db, { householdId, userId, input: createInput() })
    ).rejects.toThrow(
      new TransferInvalidError('Type the amount received in PLN')
    );
    expect(tx.transaction.create).not.toHaveBeenCalled();
  });

  it('writes the received amount on the income side across currencies', async () => {
    state.currencies = { a1: 'PLN', b2: 'EUR' };
    const { db, tx } = fake();
    await createTransfer(db, {
      householdId,
      userId,
      input: createInput({ receivedAmount: 430.12 }),
    });
    const [out, inn] = tx.transaction.create.mock.calls.map(
      ([arg]) => arg.data
    );
    expect(out.amount).toBe(100);
    expect(inn.amount).toBe(430.12);
  });

  it('answers not found for an account outside the household, writing nothing', async () => {
    delete state.currencies.a1;
    const { db, tx } = fake();
    await expect(
      createTransfer(db, { householdId, userId, input: createInput() })
    ).rejects.toBeInstanceOf(TransferNotFoundError);
    expect(tx.transaction.create).not.toHaveBeenCalled();
    expect(tx.transfer.create).not.toHaveBeenCalled();
  });
});

describe('updateTransfer', () => {
  it('locks the sides by id, then the transfer row, then the accounts by id', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, { householdId, id: 'tr1', input: { amount: 50 } });
    expect(tx.transfer.findFirst.mock.calls[0][0]).toMatchObject({
      where: { id: 'tr1', householdId },
    });
    expect(calls.slice(0, 7)).toEqual([
      'read transfer',
      'lock side in-1',
      'lock side out-1',
      'lock transfer',
      'lock account a1',
      'lock account b2',
      'read currencies',
    ]);
  });

  it('moves both sides to the new amount in one currency', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, { householdId, id: 'tr1', input: { amount: 50 } });
    const updates = tx.transaction.update.mock.calls.map(([arg]) => arg);
    expect(updates).toEqual([
      expect.objectContaining({
        where: { id: 'out-1' },
        data: expect.objectContaining({ amount: 50 }),
      }),
      expect.objectContaining({
        where: { id: 'in-1' },
        data: expect.objectContaining({ amount: 50 }),
      }),
    ]);
    expect(calls.slice(-2)).toEqual(['recompute a1', 'recompute b2']);
  });

  it('moves the date and the note on both sides', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, {
      householdId,
      id: 'tr1',
      input: { date, description: null },
    });
    for (const [arg] of tx.transaction.update.mock.calls) {
      expect(arg.data).toEqual({
        amount: undefined,
        date: new Date(date),
        description: null,
      });
    }
    expect(tx.transaction.update).toHaveBeenCalledTimes(2);
  });

  it('refuses a received amount that differs in one currency', async () => {
    const { db, tx } = fake();
    await expect(
      updateTransfer(db, {
        householdId,
        id: 'tr1',
        input: { amount: 50, receivedAmount: 49 },
      })
    ).rejects.toBeInstanceOf(TransferInvalidError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it('takes a received amount alone in one currency as the amount of both sides', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, {
      householdId,
      id: 'tr1',
      input: { receivedAmount: 49 },
    });
    expect(
      tx.transaction.update.mock.calls.map(([arg]) => arg.data.amount)
    ).toEqual([49, 49]);
  });

  it('rounds an edited amount to cents', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, {
      householdId,
      id: 'tr1',
      input: { amount: 10.005 },
    });
    expect(
      tx.transaction.update.mock.calls.map(([arg]) => arg.data.amount)
    ).toEqual([10.01, 10.01]);
  });

  it('changes each side on its own across currencies', async () => {
    state.currencies = { a1: 'PLN', b2: 'EUR' };
    const { db, tx } = fake();
    await updateTransfer(db, {
      householdId,
      id: 'tr1',
      input: { receivedAmount: 430.12 },
    });
    const updates = Object.fromEntries(
      tx.transaction.update.mock.calls.map(([arg]) => [
        arg.where.id,
        arg.data.amount,
      ])
    );
    expect(updates).toEqual({ 'out-1': undefined, 'in-1': 430.12 });
  });

  it('edits the side left of a half transfer, refusing a received amount', async () => {
    state.transfer = { outId: 'out-1', inId: null };
    state.sides = { 'out-1': 'b2' };
    const { db, tx } = fake();
    await updateTransfer(db, { householdId, id: 'tr1', input: { amount: 7 } });
    expect(tx.transaction.update).toHaveBeenCalledTimes(1);
    expect(tx.transaction.update.mock.calls[0][0]).toMatchObject({
      where: { id: 'out-1' },
      data: { amount: 7 },
    });
    expect(calls).not.toContain('recompute a1');

    tx.transaction.update.mockClear();
    await expect(
      updateTransfer(db, {
        householdId,
        id: 'tr1',
        input: { receivedAmount: 7 },
      })
    ).rejects.toBeInstanceOf(TransferInvalidError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it('answers changed when a side went away before its lock', async () => {
    // An account delete won: the side is gone and its key is now null.
    delete state.sides['in-1'];
    state.lockedTransfer = { outId: 'out-1', inId: null };
    const { db, tx } = fake();
    await expect(
      updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } })
    ).rejects.toBeInstanceOf(TransferChangedError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
    expect(recomputeAccountBalance).not.toHaveBeenCalled();
  });

  it('answers changed when the locked row names another side than the one read', async () => {
    // Both sides it read still lock, but the row no longer names them.
    state.lockedTransfer = { outId: 'out-1', inId: 'in-2' };
    const { db, tx } = fake();
    await expect(
      updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } })
    ).rejects.toBeInstanceOf(TransferChangedError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it('answers changed when a side it names did not lock', async () => {
    // The row is unchanged, yet one side's lock found nothing.
    delete state.sides['in-1'];
    const { db, tx } = fake();
    await expect(
      updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } })
    ).rejects.toBeInstanceOf(TransferChangedError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it('locks the transfer row with FOR UPDATE by its id', async () => {
    const { db, tx } = fake();
    await updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } });
    const [strings, ...values] = tx.$queryRaw.mock.calls[0] as unknown as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(strings.join('?')).toMatch(
      /SELECT "outId", "inId" FROM "Transfer" WHERE "id" = \? FOR UPDATE/
    );
    expect(values).toEqual(['tr1']);
  });

  it('answers not found when the transfer is gone under its lock', async () => {
    state.lockedTransfer = null;
    const { db, tx } = fake();
    await expect(
      updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } })
    ).rejects.toBeInstanceOf(TransferNotFoundError);
    expect(tx.transaction.update).not.toHaveBeenCalled();
  });

  it("answers not found for another household's transfer", async () => {
    state.transfer = null;
    const { db } = fake();
    await expect(
      updateTransfer(db, { householdId, id: 'tr1', input: { amount: 5 } })
    ).rejects.toBeInstanceOf(TransferNotFoundError);
    expect(lockTransactionForWrite).not.toHaveBeenCalled();
  });
});

describe('deleteTransfer', () => {
  it('takes the same locks, deletes the transfer row first, then the sides', async () => {
    const { db } = fake();
    await deleteTransfer(db, { householdId, id: 'tr1' });
    expect(calls).toEqual([
      'read transfer',
      'lock side in-1',
      'lock side out-1',
      'lock transfer',
      'lock account a1',
      'lock account b2',
      'delete transfer',
      'delete out-1',
      'delete in-1',
      'recompute a1',
      'recompute b2',
    ]);
  });

  it('deletes a half transfer and recomputes only the account left', async () => {
    state.transfer = { outId: null, inId: 'in-1' };
    state.sides = { 'in-1': 'a1' };
    const { db } = fake();
    await deleteTransfer(db, { householdId, id: 'tr1' });
    expect(calls).toEqual([
      'read transfer',
      'lock side in-1',
      'lock transfer',
      'lock account a1',
      'delete transfer',
      'delete in-1',
      'recompute a1',
    ]);
  });

  it('recomputes only the accounts whose lock found them', async () => {
    delete state.currencies.b2;
    const { db } = fake();
    await deleteTransfer(db, { householdId, id: 'tr1' });
    expect(calls.filter((call) => call.startsWith('recompute'))).toEqual([
      'recompute a1',
    ]);
  });

  it('deletes nothing when a side went away before its lock', async () => {
    delete state.sides['out-1'];
    state.lockedTransfer = { outId: null, inId: 'in-1' };
    const { db, tx } = fake();
    await expect(
      deleteTransfer(db, { householdId, id: 'tr1' })
    ).rejects.toBeInstanceOf(TransferChangedError);
    expect(tx.transfer.delete).not.toHaveBeenCalled();
    expect(tx.transaction.delete).not.toHaveBeenCalled();
  });

  it('deletes nothing when the transfer is gone under its lock', async () => {
    state.lockedTransfer = null;
    const { db, tx } = fake();
    await expect(
      deleteTransfer(db, { householdId, id: 'tr1' })
    ).rejects.toBeInstanceOf(TransferNotFoundError);
    expect(tx.transfer.delete).not.toHaveBeenCalled();
    expect(tx.transaction.delete).not.toHaveBeenCalled();
  });
});
