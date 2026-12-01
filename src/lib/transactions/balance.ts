import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';

/** Round a money amount to cents, so float noise such as 1e-15 never reaches the database. */
export function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

/**
 * Income minus expense over all of an account's transactions (amounts are
 * stored positive). The account's balance is its openingBalance plus this.
 */
export async function getAccountNetTransactions(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  userId: string
): Promise<number> {
  const aggregates = await prisma.transaction.groupBy({
    by: ['type'],
    where: { accountId, userId },
    _sum: { amount: true },
  });

  let income = 0;
  let expense = 0;
  for (const row of aggregates) {
    if (row.type === TransactionType.INCOME) income = row._sum.amount || 0;
    if (row.type === TransactionType.EXPENSE) expense = row._sum.amount || 0;
  }

  return income - expense;
}

/**
 * Lock the account row and return its openingBalance, or null when the account
 * does not exist or belongs to someone else. Every write that derives balance
 * or openingBalance from the transaction sums calls this first, inside a Prisma
 * transaction, so two such writes on one account run one after the other and
 * each reads the other's committed result.
 *
 * FOR NO KEY UPDATE, not FOR UPDATE: inserting a transaction takes FOR KEY
 * SHARE on the account row through the foreign key, and FOR UPDATE conflicts
 * with it, so two concurrent transaction creates deadlocked (Postgres 40P01).
 *
 * openingBalance goes through Number(): once the column is numeric (household
 * spec, rollout step 0), $queryRaw is expected to return a Prisma.Decimal, and
 * Decimal + number concatenates strings (100 + 50 would store 10050).
 */
export async function lockAccountForBalanceWrite(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  userId: string
): Promise<{ id: string; openingBalance: number } | null> {
  const rows = await prisma.$queryRaw<
    { id: string; openingBalance: number | Prisma.Decimal }[]
  >`SELECT "id", "openingBalance" FROM "FinancialAccount"
    WHERE "id" = ${accountId} AND "userId" = ${userId}
    FOR NO KEY UPDATE`;
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, openingBalance: Number(row.openingBalance) };
}

/**
 * Recompute an account's balance (openingBalance + income - expense) and
 * lastActivity from all its transactions.
 * Use inside a Prisma transaction for consistency.
 */
export async function recomputeAccountBalance(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  userId: string
) {
  const account = await lockAccountForBalanceWrite(prisma, accountId, userId);
  if (!account) {
    throw new Error('Account not found or access denied');
  }

  const net = await getAccountNetTransactions(prisma, accountId, userId);

  const latestTx = await prisma.transaction.findFirst({
    where: { accountId, userId },
    orderBy: { date: 'desc' },
    select: { date: true },
  });

  const balance = roundToCents(account.openingBalance + net);

  return prisma.financialAccount.update({
    where: { id: accountId, userId },
    data: { balance, lastActivity: latestTx?.date ?? null },
    select: { id: true, balance: true, lastActivity: true },
  });
}

/**
 * Lock the transaction row and return its id and account, or null when it does
 * not exist or belongs to someone else. Every edit or delete of a transaction
 * calls this first, inside a Prisma transaction, before locking any account:
 * the account it reads is then the one it is in until the commit (a concurrent
 * move cannot change it), and every path takes its locks in the same order,
 * transaction row first, then accounts sorted by id, so none can deadlock.
 *
 * FOR UPDATE is safe here, unlike on accounts: no foreign key references a
 * transaction row, so nothing takes FOR KEY SHARE on it.
 */
export async function lockTransactionForWrite(
  prisma: PrismaClient | Prisma.TransactionClient,
  transactionId: string,
  userId: string
): Promise<{ id: string; accountId: string } | null> {
  const rows = await prisma.$queryRaw<{ id: string; accountId: string }[]>`
    SELECT "id", "accountId" FROM "Transaction"
    WHERE "id" = ${transactionId} AND "userId" = ${userId}
    FOR UPDATE`;
  return rows[0] ?? null;
}
