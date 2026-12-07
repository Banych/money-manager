import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import {
  futureNet,
  getAccountNetTransactions,
  lockAccountForBalanceWrite,
  lockAccountForDelete,
  lockTransactionForWrite,
  openingBalanceFor,
  recomputeAccountBalance,
  roundToCents,
} from '@/lib/transactions/balance';

// A stand-in for the Prisma client: only the calls balance.ts makes, each a
// vi.fn() the test sets up. Nothing here can reach a database.
function createFakePrisma() {
  const fake = {
    $queryRaw: vi.fn(),
    transaction: {
      groupBy: vi.fn(),
      findFirst: vi.fn(),
    },
    financialAccount: {
      update: vi.fn(),
    },
  };
  return { fake, prisma: fake as unknown as PrismaClient };
}

const D = (value: string | number) => new Prisma.Decimal(value);
/** A Decimal's value as text, for exact comparisons. */
const text = (value: Prisma.Decimal) => value.toFixed(2);

const accountId = 'account-1';
const householdId = 'household-1';

type Fake = ReturnType<typeof createFakePrisma>['fake'];

function sumsByType(fake: Fake, income: string | null, expense: string | null) {
  fake.transaction.groupBy.mockResolvedValue([
    {
      type: TransactionType.INCOME,
      _sum: { amount: income === null ? null : D(income) },
    },
    {
      type: TransactionType.EXPENSE,
      _sum: { amount: expense === null ? null : D(expense) },
    },
  ]);
}

describe('roundToCents', () => {
  it.each([
    [0.1 + 0.2, 0.3],
    [10.005, 10.01],
    [-3.14159, -3.14],
    [1e-15, 0],
    [100, 100],
  ])('rounds %s to %s', (amount, expected) => {
    expect(roundToCents(amount)).toBe(expected);
  });
});

describe('getAccountNetTransactions', () => {
  let fake: Fake;
  let prisma: PrismaClient;

  beforeEach(() => {
    ({ fake, prisma } = createFakePrisma());
  });

  it('returns income minus expense as a Decimal', async () => {
    sumsByType(fake, '1500', '420.5');
    const net = await getAccountNetTransactions(prisma, accountId, householdId);
    expect(text(net)).toBe('1079.50');
  });

  it('sums only the given account, within the household', async () => {
    sumsByType(fake, '0', '0');
    await getAccountNetTransactions(prisma, accountId, householdId);
    expect(fake.transaction.groupBy).toHaveBeenCalledWith({
      by: ['type'],
      where: { accountId, account: { householdId } },
      _sum: { amount: true },
    });
  });

  it('counts a type with no rows as zero', async () => {
    fake.transaction.groupBy.mockResolvedValue([
      { type: TransactionType.EXPENSE, _sum: { amount: D('30') } },
    ]);
    const net = await getAccountNetTransactions(prisma, accountId, householdId);
    expect(text(net)).toBe('-30.00');
  });

  it('counts a null sum as zero', async () => {
    sumsByType(fake, null, null);
    const net = await getAccountNetTransactions(prisma, accountId, householdId);
    expect(text(net)).toBe('0.00');
  });

  it('returns zero for an account with no transactions', async () => {
    fake.transaction.groupBy.mockResolvedValue([]);
    const net = await getAccountNetTransactions(prisma, accountId, householdId);
    expect(text(net)).toBe('0.00');
  });
});

describe('lockAccountForBalanceWrite', () => {
  let fake: Fake;
  let prisma: PrismaClient;

  beforeEach(() => {
    ({ fake, prisma } = createFakePrisma());
  });

  it('locks the row with FOR NO KEY UPDATE and passes the ids as parameters', async () => {
    fake.$queryRaw.mockResolvedValue([{ id: accountId, openingBalance: 50 }]);

    await lockAccountForBalanceWrite(prisma, accountId, householdId);

    const [strings, ...values] = fake.$queryRaw.mock.calls[0];
    const sql = (strings as string[]).join('?');
    expect(sql).toContain('FOR NO KEY UPDATE');
    expect(sql).not.toMatch(/FOR UPDATE/);
    expect(sql).toContain('"id" = ?');
    expect(sql).toContain('"householdId" = ?');
    expect(sql).not.toContain('"userId"');
    expect(values).toEqual([accountId, householdId]);
  });

  it('returns the locked account', async () => {
    fake.$queryRaw.mockResolvedValue([
      { id: accountId, openingBalance: D('50') },
    ]);
    const locked = await lockAccountForBalanceWrite(
      prisma,
      accountId,
      householdId
    );
    expect(locked?.id).toBe(accountId);
    expect(text(locked!.openingBalance)).toBe('50.00');
  });

  it('returns null when no row matches', async () => {
    fake.$queryRaw.mockResolvedValue([]);
    await expect(
      lockAccountForBalanceWrite(prisma, accountId, householdId)
    ).resolves.toBeNull();
  });

  // Nothing types a raw row, so a number or a string is wrapped too.
  it.each([[D('100.25')], [100.25], ['100.25']])(
    'returns openingBalance %s as a Decimal',
    async (raw) => {
      fake.$queryRaw.mockResolvedValue([
        { id: accountId, openingBalance: raw },
      ]);
      const locked = await lockAccountForBalanceWrite(
        prisma,
        accountId,
        householdId
      );
      expect(Prisma.Decimal.isDecimal(locked?.openingBalance)).toBe(true);
      expect(text(locked!.openingBalance)).toBe('100.25');
    }
  );
});

describe('recomputeAccountBalance', () => {
  let fake: Fake;
  let prisma: PrismaClient;

  beforeEach(() => {
    ({ fake, prisma } = createFakePrisma());
    fake.financialAccount.update.mockImplementation(async ({ data }) => ({
      id: accountId,
      ...data,
    }));
  });

  it('stores openingBalance plus income minus expense, in Decimal', async () => {
    fake.$queryRaw.mockResolvedValue([
      { id: accountId, openingBalance: D('0.1') },
    ]);
    sumsByType(fake, '0.2', '0');
    const latest = new Date('2026-11-10T08:30:00.000Z');
    fake.transaction.findFirst.mockResolvedValue({ date: latest });

    await recomputeAccountBalance(prisma, accountId, householdId);

    const [call] = fake.financialAccount.update.mock.calls[0];
    expect(call.where).toEqual({ id: accountId, householdId });
    expect(call.select).toEqual({
      id: true,
      balance: true,
      lastActivity: true,
    });
    expect(call.data.lastActivity).toBe(latest);
    expect(Prisma.Decimal.isDecimal(call.data.balance)).toBe(true);
    expect(text(call.data.balance)).toBe('0.30');
  });

  it('can produce a negative balance', async () => {
    fake.$queryRaw.mockResolvedValue([
      { id: accountId, openingBalance: D('100') },
    ]);
    sumsByType(fake, '0', '250.75');
    fake.transaction.findFirst.mockResolvedValue({ date: new Date() });

    const result = await recomputeAccountBalance(
      prisma,
      accountId,
      householdId
    );

    expect(text(result.balance)).toBe('-150.75');
  });

  it('adds a Decimal openingBalance arithmetically, not as a string', async () => {
    fake.$queryRaw.mockResolvedValue([
      { id: accountId, openingBalance: D('100') },
    ]);
    sumsByType(fake, '50', '0');
    fake.transaction.findFirst.mockResolvedValue(null);

    const result = await recomputeAccountBalance(
      prisma,
      accountId,
      householdId
    );

    expect(text(result.balance)).toBe('150.00');
  });

  it('sets lastActivity to null when the account has no transactions', async () => {
    fake.$queryRaw.mockResolvedValue([
      { id: accountId, openingBalance: D('75') },
    ]);
    fake.transaction.groupBy.mockResolvedValue([]);
    fake.transaction.findFirst.mockResolvedValue(null);

    const result = await recomputeAccountBalance(
      prisma,
      accountId,
      householdId
    );

    expect(result.lastActivity).toBeNull();
    expect(text(result.balance)).toBe('75.00');
  });

  it('takes lastActivity from the newest transaction of this account and user', async () => {
    fake.$queryRaw.mockResolvedValue([{ id: accountId, openingBalance: 0 }]);
    fake.transaction.groupBy.mockResolvedValue([]);
    fake.transaction.findFirst.mockResolvedValue(null);

    await recomputeAccountBalance(prisma, accountId, householdId);

    expect(fake.transaction.findFirst).toHaveBeenCalledWith({
      where: { accountId, account: { householdId } },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
  });

  it('locks the account before reading the sums', async () => {
    fake.$queryRaw.mockResolvedValue([{ id: accountId, openingBalance: 0 }]);
    fake.transaction.groupBy.mockResolvedValue([]);
    fake.transaction.findFirst.mockResolvedValue(null);

    await recomputeAccountBalance(prisma, accountId, householdId);

    const lockOrder = fake.$queryRaw.mock.invocationCallOrder[0];
    const sumOrder = fake.transaction.groupBy.mock.invocationCallOrder[0];
    expect(lockOrder).toBeLessThan(sumOrder);
  });

  it('throws and writes nothing when the account is not the user’s', async () => {
    fake.$queryRaw.mockResolvedValue([]);

    await expect(
      recomputeAccountBalance(prisma, accountId, householdId)
    ).rejects.toThrow('Account not found or access denied');
    expect(fake.transaction.groupBy).not.toHaveBeenCalled();
    expect(fake.financialAccount.update).not.toHaveBeenCalled();
  });
});

describe('lockAccountForDelete', () => {
  let fake: Fake;
  let prisma: PrismaClient;

  beforeEach(() => {
    ({ fake, prisma } = createFakePrisma());
  });

  // The lock order of every transaction edit: transaction rows, then the
  // account. The other way round, a delete and an edit deadlocked.
  it("locks the account's transaction rows first, then the account row", async () => {
    fake.$queryRaw
      .mockResolvedValueOnce([{ id: 'tx-1' }])
      .mockResolvedValueOnce([{ balance: '0.00' }]);

    await lockAccountForDelete(prisma, accountId);

    const [rowsStrings, ...rowsValues] = fake.$queryRaw.mock.calls[0];
    const rowsSql = (rowsStrings as string[]).join('?');
    expect(rowsSql).toContain('FROM "Transaction"');
    expect(rowsSql).toContain('"accountId" = ?');
    expect(rowsSql).toContain('ORDER BY "id"');
    expect(rowsSql).toMatch(/FOR UPDATE\s*$/);
    expect(rowsValues).toEqual([accountId]);

    const [accountStrings, ...accountValues] = fake.$queryRaw.mock.calls[1];
    const accountSql = (accountStrings as string[]).join('?');
    expect(accountSql).toContain('FROM "FinancialAccount"');
    // FOR UPDATE, not FOR NO KEY UPDATE: the row is deleted next.
    expect(accountSql).toMatch(/FOR UPDATE\s*$/);
    expect(accountSql).not.toContain('NO KEY');
    expect(accountValues).toEqual([accountId]);
  });

  it('returns the balance as a Decimal', async () => {
    fake.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ balance: '-0.01' }]);

    const balance = await lockAccountForDelete(prisma, accountId);
    expect(balance && text(balance)).toBe('-0.01');
  });

  it('returns null when the account is gone', async () => {
    fake.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    await expect(lockAccountForDelete(prisma, accountId)).resolves.toBeNull();
  });
});

describe('lockTransactionForWrite', () => {
  let fake: Fake;
  let prisma: PrismaClient;

  beforeEach(() => {
    ({ fake, prisma } = createFakePrisma());
  });

  it('locks the row by id alone, then checks the household unlocked', async () => {
    fake.$queryRaw
      .mockResolvedValueOnce([{ id: 'tx-1', accountId }])
      .mockResolvedValueOnce([{ '?column?': 1 }]);

    await lockTransactionForWrite(prisma, 'tx-1', householdId);

    expect(fake.$queryRaw).toHaveBeenCalledTimes(2);
    const [lockStrings, ...lockValues] = fake.$queryRaw.mock.calls[0];
    const lockSql = (lockStrings as string[]).join('?');
    expect(lockSql).toContain('FROM "Transaction"');
    expect(lockSql).toContain('FOR UPDATE');
    expect(lockSql).toContain('"id" = ?');
    // No household condition (and no join) on the locking statement: see the
    // comment on lockTransactionForWrite.
    expect(lockSql).not.toContain('householdId');
    expect(lockSql).not.toMatch(/JOIN|"FinancialAccount"/);
    expect(lockValues).toEqual(['tx-1']);

    const [checkStrings, ...checkValues] = fake.$queryRaw.mock.calls[1];
    const checkSql = (checkStrings as string[]).join('?');
    expect(checkSql).toContain('FROM "FinancialAccount"');
    expect(checkSql).toContain('"householdId" = ?');
    expect(checkSql).not.toMatch(/FOR (NO KEY )?UPDATE|FOR SHARE/);
    expect(checkValues).toEqual([accountId, householdId]);
  });

  it('returns the locked transaction and its account', async () => {
    fake.$queryRaw
      .mockResolvedValueOnce([{ id: 'tx-1', accountId }])
      .mockResolvedValueOnce([{ '?column?': 1 }]);
    await expect(
      lockTransactionForWrite(prisma, 'tx-1', householdId)
    ).resolves.toEqual({ id: 'tx-1', accountId });
  });

  it('returns null when the account is in another household', async () => {
    fake.$queryRaw
      .mockResolvedValueOnce([{ id: 'tx-1', accountId }])
      .mockResolvedValueOnce([]);
    await expect(
      lockTransactionForWrite(prisma, 'tx-1', householdId)
    ).resolves.toBeNull();
  });

  it('returns null when the transaction is missing, without a second query', async () => {
    fake.$queryRaw.mockResolvedValueOnce([]);
    await expect(
      lockTransactionForWrite(prisma, 'tx-1', householdId)
    ).resolves.toBeNull();
    expect(fake.$queryRaw).toHaveBeenCalledTimes(1);
  });
});

describe('openingBalanceFor', () => {
  it('sets the balance and the opening balance that gives it, in Decimal', () => {
    const result = openingBalanceFor(D('549.27'), D('25.10'));

    expect(text(result.balance)).toBe('549.27');
    expect(text(result.openingBalance)).toBe('524.17');
  });

  it('keeps a negative net exact', () => {
    expect(text(openingBalanceFor(D('0.30'), D('-0.10')).openingBalance)).toBe(
      '0.40'
    );
  });
});

describe('futureNet', () => {
  const at = new Date('2026-12-07T10:00:00Z');

  it("reads only the account's entries dated after the moment", async () => {
    const { fake, prisma } = createFakePrisma();
    sumsByType(fake, '10.00', null);

    await futureNet(prisma, accountId, householdId, at);

    expect(fake.transaction.groupBy).toHaveBeenCalledWith({
      by: ['type'],
      where: { accountId, account: { householdId }, date: { gt: at } },
      _sum: { amount: true },
    });
  });

  it('counts a later income up', async () => {
    const { fake, prisma } = createFakePrisma();
    sumsByType(fake, '10.00', null);

    expect(text(await futureNet(prisma, accountId, householdId, at))).toBe(
      '10.00'
    );
  });

  it('counts a later expense down', async () => {
    const { fake, prisma } = createFakePrisma();
    sumsByType(fake, null, '4.20');

    expect(text(await futureNet(prisma, accountId, householdId, at))).toBe(
      '-4.20'
    );
  });

  it('is zero with nothing later', async () => {
    const { fake, prisma } = createFakePrisma();
    fake.transaction.groupBy.mockResolvedValue([]);

    expect(text(await futureNet(prisma, accountId, householdId, at))).toBe(
      '0.00'
    );
  });
});
