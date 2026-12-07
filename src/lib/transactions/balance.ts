import { Prisma, PrismaClient, TransactionType } from '@/generated/prisma';
import { ZERO } from '@/lib/money';

/**
 * Round an incoming money amount (a number from a request) to cents before it
 * is written, so the value the API returns equals the stored one.
 */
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
  householdId: string
): Promise<Prisma.Decimal> {
  const aggregates = await prisma.transaction.groupBy({
    by: ['type'],
    where: { accountId, account: { householdId } },
    _sum: { amount: true },
  });
  return netOf(aggregates);
}

/**
 * Income minus expense over an account's entries dated after `at`: what the
 * stored balance holds that a bank cannot know about yet. The balance as of
 * `at` is the stored balance minus this.
 */
export async function futureNet(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  householdId: string,
  at: Date
): Promise<Prisma.Decimal> {
  const aggregates = await prisma.transaction.groupBy({
    by: ['type'],
    where: { accountId, account: { householdId }, date: { gt: at } },
    _sum: { amount: true },
  });
  return netOf(aggregates);
}

/**
 * The two columns that make an account hold `target` now: the balance, and
 * the opening balance that gives it with `net` (the account's income minus
 * expense, read under its lock). Callers hold lockAccountForBalanceWrite()
 * and write the result themselves.
 */
export function openingBalanceFor(
  target: Prisma.Decimal,
  net: Prisma.Decimal
): { balance: Prisma.Decimal; openingBalance: Prisma.Decimal } {
  return { balance: target, openingBalance: target.minus(net) };
}

function netOf(
  aggregates: {
    type: TransactionType;
    _sum: { amount: Prisma.Decimal | null };
  }[]
): Prisma.Decimal {
  let income = ZERO;
  let expense = ZERO;
  for (const row of aggregates) {
    if (row.type === TransactionType.INCOME) income = row._sum.amount ?? ZERO;
    if (row.type === TransactionType.EXPENSE) expense = row._sum.amount ?? ZERO;
  }

  return income.minus(expense);
}

/**
 * Lock the account row and return its openingBalance, or null when the account
 * does not exist or belongs to another household. Every write that derives balance
 * or openingBalance from the transaction sums calls this first, inside a Prisma
 * transaction, so two such writes on one account run one after the other and
 * each reads the other's committed result. Entry creates (POST
 * /api/transactions, a trip that logs its expense) take it before they insert,
 * so a currency change, which checks for entries under it, cannot miss one.
 *
 * FOR NO KEY UPDATE, not FOR UPDATE: inserting a transaction takes FOR KEY
 * SHARE on the account row through the foreign key, and FOR UPDATE conflicts
 * with it, so two concurrent transaction creates deadlocked (Postgres 40P01).
 *
 * openingBalance is wrapped in a Prisma.Decimal whatever $queryRaw hands back
 * (a Decimal for the numeric column, but nothing types a raw row), so callers
 * never add it to a number: Decimal + number concatenates strings.
 */
export async function lockAccountForBalanceWrite(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  householdId: string
): Promise<{ id: string; openingBalance: Prisma.Decimal } | null> {
  const rows = await prisma.$queryRaw<
    { id: string; openingBalance: Prisma.Decimal.Value }[]
  >`SELECT "id", "openingBalance" FROM "FinancialAccount"
    WHERE "id" = ${accountId} AND "householdId" = ${householdId}
    FOR NO KEY UPDATE`;
  const row = rows[0];
  if (!row) return null;
  return { id: row.id, openingBalance: new Prisma.Decimal(row.openingBalance) };
}

/**
 * Lock an account for deletion and return its balance, or null when it does
 * not exist (or no longer). Same lock order as every transaction edit: the
 * account's transaction rows first (by id), then the account row. FOR
 * UPDATE on the account, because the row is about to go: it waits for
 * entry creates and balance writes already holding it, so the balance read
 * here includes them, and a create or move that comes after finds the
 * account gone. Ownership is checked by the caller first (an unlocked read),
 * as `lockTransactionForWrite()` does, so no other household's rows wait.
 *
 * Transfers: deleting the account cascades to its entries, and each side
 * among them sets its `Transfer` row's key to null, so this path takes a
 * `Transfer` row after its entries and the account. Every transfer write
 * locks the side rows before the `Transfer` row (`src/lib/transfers/`),
 * so the two orders cannot deadlock; keep it that way rather than locking
 * `Transfer` rows here.
 */
export async function lockAccountForDelete(
  prisma: Prisma.TransactionClient,
  accountId: string
): Promise<Prisma.Decimal | null> {
  await prisma.$queryRaw`SELECT "id" FROM "Transaction"
    WHERE "accountId" = ${accountId}
    ORDER BY "id"
    FOR UPDATE`;
  const rows = await prisma.$queryRaw<{ balance: Prisma.Decimal.Value }[]>`
    SELECT "balance" FROM "FinancialAccount"
    WHERE "id" = ${accountId}
    FOR UPDATE`;
  const row = rows[0];
  return row ? new Prisma.Decimal(row.balance) : null;
}

/**
 * Recompute an account's balance (openingBalance + income - expense) and
 * lastActivity from all its transactions.
 * Use inside a Prisma transaction for consistency.
 */
export async function recomputeAccountBalance(
  prisma: PrismaClient | Prisma.TransactionClient,
  accountId: string,
  householdId: string
) {
  const account = await lockAccountForBalanceWrite(
    prisma,
    accountId,
    householdId
  );
  if (!account) {
    throw new Error('Account not found or access denied');
  }

  const net = await getAccountNetTransactions(prisma, accountId, householdId);

  const latestTx = await prisma.transaction.findFirst({
    where: { accountId, account: { householdId } },
    orderBy: { date: 'desc' },
    select: { date: true },
  });

  const balance = account.openingBalance.plus(net).toDecimalPlaces(2);

  return prisma.financialAccount.update({
    where: { id: accountId, householdId },
    data: { balance, lastActivity: latestTx?.date ?? null },
    select: { id: true, balance: true, lastActivity: true },
  });
}

/**
 * Lock the transaction row and return its id and account, or null when it does
 * not exist or its account belongs to another household. Every edit or delete
 * of a transaction
 * calls this first, inside a Prisma transaction, before locking any account:
 * the account it reads is then the one it is in until the commit (a concurrent
 * move cannot change it), and every path takes its locks in the same order,
 * transaction row first, then accounts sorted by id, so none can deadlock.
 *
 * FOR UPDATE is safe here, unlike on accounts. Three foreign keys reference
 * a transaction row: `ShoppingTrip.transactionId`, `Transfer.outId` and
 * `Transfer.inId`. The only insert that takes FOR KEY SHARE on an existing
 * row through them is a trip attaching an existing expense, which locks the
 * row with this function first (`finishTrip()`), so it never waits on
 * another transaction's FOR UPDATE while holding locks of its own. A trip
 * that logs its own expense, and every `Transfer` insert, reference rows
 * their own transaction just created: never link an existing row as a
 * transfer side.
 *
 * Two statements: the lock by id alone, then an unlocked household check on
 * the account it returned. A join would either lock the account row out of
 * order (plain FOR UPDATE) or, while waiting on a row a concurrent move
 * changed, re-check it against the old account and drop it, answering 404
 * instead of waiting (FOR UPDATE OF, or an IN subquery). Under READ COMMITTED
 * the second statement takes a new snapshot and sees the committed move.
 * Locking another household's row by id blocks only for the moment of the
 * check; the ids are unguessable cuids.
 */
export async function lockTransactionForWrite(
  prisma: PrismaClient | Prisma.TransactionClient,
  transactionId: string,
  householdId: string
): Promise<{ id: string; accountId: string } | null> {
  const rows = await prisma.$queryRaw<{ id: string; accountId: string }[]>`
    SELECT "id", "accountId" FROM "Transaction"
    WHERE "id" = ${transactionId}
    FOR UPDATE`;
  const row = rows[0];
  if (!row) return null;
  const owned = await prisma.$queryRaw<unknown[]>`
    SELECT 1 FROM "FinancialAccount"
    WHERE "id" = ${row.accountId} AND "householdId" = ${householdId}`;
  return owned.length ? row : null;
}
