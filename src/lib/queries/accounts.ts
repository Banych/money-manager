import type { FinancialAccountType } from '@/generated/prisma';
import { db } from '@/lib/db';
import { moneyToNumber } from '@/lib/money';
import { dailyBalances } from '@/lib/transactions/daily-balances';

export interface AccountOverview {
  id: string;
  name: string;
  type: FinancialAccountType;
  currency: string;
  balance: number;
  /**
   * The newest entry dated up to the last day given, read from the entries:
   * the stored `lastActivity` starts at the account's creation and counts
   * future-dated entries. Null without one.
   */
  lastEntry: Date | null;
  /** The balance at the end of each day given, oldest first. */
  line: number[];
}

/**
 * The household's accounts with their balance at the end of each of `ends`
 * (the days' last milliseconds, oldest first): three reads, whatever the
 * number of accounts (the accounts, every entry dated after the first day,
 * and each account's newest entry up to the last day). Each point is the
 * day's closing balance, so an entry dated later is not in it yet, while
 * `balance` is the stored balance, which holds it.
 */
export async function getAccountsOverview(
  householdId: string,
  ends: Date[]
): Promise<AccountOverview[]> {
  const accounts = await db.financialAccount.findMany({
    where: { householdId },
    select: {
      id: true,
      name: true,
      type: true,
      currency: true,
      balance: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  if (accounts.length === 0) return [];

  const [rows, latest] =
    ends.length > 0
      ? await Promise.all([
          db.transaction.findMany({
            where: { account: { householdId }, date: { gt: ends[0] } },
            select: { accountId: true, date: true, type: true, amount: true },
          }),
          db.transaction.groupBy({
            by: ['accountId'],
            where: { account: { householdId }, date: { lte: ends.at(-1) } },
            _max: { date: true },
          }),
        ])
      : [[], []];
  const lastEntries = new Map(
    latest.map((group) => [group.accountId, group._max.date])
  );

  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    balance: moneyToNumber(account.balance),
    lastEntry: lastEntries.get(account.id) ?? null,
    line: dailyBalances(
      account.balance,
      rows.filter((row) => row.accountId === account.id),
      ends
    ),
  }));
}
