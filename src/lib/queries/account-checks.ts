import { Prisma } from '@/generated/prisma';
import type { CheckSummary } from '@/lib/accounts/balance-check';
import { authorName, authorSelect } from '@/lib/author';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';
import {
  futureNet,
  getAccountNetTransactions,
  lockAccountForBalanceWrite,
  openingBalanceFor,
} from '@/lib/transactions/balance';

/** A check as the API and screens get it. */
export type AccountCheckJson = Omit<CheckSummary, 'checkedAt'> & {
  id: string;
  checkedAt: string;
};

const checkInclude = { user: authorSelect } as const;

type CheckRow = Prisma.AccountCheckGetPayload<{
  include: typeof checkInclude;
}>;

/** The difference is worked out in Decimal, then turned into a number. */
function toCheckJson(row: CheckRow): AccountCheckJson {
  return {
    id: row.id,
    checkedAt: row.checkedAt.toISOString(),
    bankBalance: moneyToNumber(row.bankBalance),
    appBalance: moneyToNumber(row.appBalance),
    difference: moneyToNumber(row.bankBalance.minus(row.appBalance)),
    currency: row.currency,
    by: authorName(row.user) ?? 'Someone',
  };
}

/**
 * Record a check, inside db.$transaction. Null when the account is not the
 * household's (or is gone). Under the account's balance lock: the stored
 * balance is read after it, so an entry committed just before counts, and
 * the balance fix cannot interleave with an entry create or a recompute.
 *
 * The app's figure is the balance as of `now`: the stored balance less the
 * entries dated later, which the bank cannot know about yet. With
 * `setBalance`, the account is set so that figure equals the bank's (the
 * target is the bank's figure plus those later entries), and the check
 * records a match.
 */
export async function recordAccountCheck(
  tx: Prisma.TransactionClient,
  input: {
    householdId: string;
    accountId: string;
    userId: string;
    bankBalance: Prisma.Decimal;
    setBalance: boolean;
    now: Date;
  }
): Promise<AccountCheckJson | null> {
  const { householdId, accountId, userId, bankBalance, setBalance, now } =
    input;
  const locked = await lockAccountForBalanceWrite(tx, accountId, householdId);
  if (!locked) return null;

  const account = await tx.financialAccount.findUnique({
    where: { id: accountId, householdId },
    select: { balance: true, currency: true },
  });
  if (!account) return null;

  const later = await futureNet(tx, accountId, householdId, now);
  let appBalance: Prisma.Decimal;
  if (setBalance) {
    const net = await getAccountNetTransactions(tx, accountId, householdId);
    await tx.financialAccount.update({
      where: { id: accountId, householdId },
      data: openingBalanceFor(bankBalance.plus(later), net),
    });
    appBalance = bankBalance;
  } else {
    appBalance = account.balance.minus(later);
  }

  const row = await tx.accountCheck.create({
    data: {
      householdId,
      accountId,
      userId,
      checkedAt: now,
      bankBalance,
      appBalance,
      currency: account.currency,
    },
    include: checkInclude,
  });
  return toCheckJson(row);
}

/**
 * An account's checks, newest first; null when the account is not the
 * household's, so the route can answer 404 rather than an empty list.
 */
export async function getAccountChecks(
  householdId: string,
  accountId: string,
  limit = 20
): Promise<AccountCheckJson[] | null> {
  const account = await db.financialAccount.findFirst({
    where: { id: accountId, householdId },
    select: { id: true },
  });
  if (!account) return null;
  const rows = await db.accountCheck.findMany({
    where: { accountId, householdId },
    orderBy: [{ checkedAt: 'desc' }, { id: 'desc' }],
    take: limit,
    include: checkInclude,
  });
  return rows.map(toCheckJson);
}

/** Each of the household's accounts' newest check, by account id. */
export async function getLatestChecks(
  householdId: string
): Promise<Map<string, AccountCheckJson>> {
  const rows = await db.accountCheck.findMany({
    where: { householdId },
    distinct: ['accountId'],
    orderBy: [{ accountId: 'asc' }, { checkedAt: 'desc' }, { id: 'desc' }],
    include: checkInclude,
  });
  return new Map(rows.map((row) => [row.accountId, toCheckJson(row)]));
}
