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
  /** The latest entry's date (kept by the balance recompute); null without one. */
  lastActivity: Date | null;
  /** The balance at the end of each day given, oldest first. */
  line: number[];
}

/**
 * The household's accounts with their balance at the end of each of `ends`
 * (the days' last milliseconds, oldest first): two reads, the accounts and
 * every entry dated after the first day, whatever the number of accounts.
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
      lastActivity: true,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  if (accounts.length === 0) return [];

  const rows =
    ends.length > 0
      ? await db.transaction.findMany({
          where: { account: { householdId }, date: { gt: ends[0] } },
          select: { accountId: true, date: true, type: true, amount: true },
        })
      : [];

  return accounts.map((account) => ({
    id: account.id,
    name: account.name,
    type: account.type,
    currency: account.currency,
    balance: moneyToNumber(account.balance),
    lastActivity: account.lastActivity,
    line: dailyBalances(
      account.balance,
      rows.filter((row) => row.accountId === account.id),
      ends
    ),
  }));
}
