import { TransactionType } from '@/generated/prisma';
import { roundToCents } from '@/lib/transactions/balance';

/** Income and expenses of one currency over a period. */
export type CurrencyTotals = {
  currency: string;
  income: number;
  expenses: number;
  /** Transactions in this currency. */
  count: number;
};

export type TransactionTotals = {
  /** All transactions in the period, every currency. */
  count: number;
  /** One entry per currency, the most used first. */
  currencies: CurrencyTotals[];
};

/** Shape of `db.transaction.groupBy({ by: ['accountId', 'type'] })` rows. */
export type TransactionGroup = {
  accountId: string;
  type: TransactionType;
  _sum: { amount: number | null };
  _count: { _all: number };
};

const byUsageThenName = (
  a: { currency: string; count: number },
  b: { currency: string; count: number }
) => b.count - a.count || a.currency.localeCompare(b.currency);

/**
 * Folds per-account, per-type sums into per-currency totals. Amounts in
 * different currencies are never added together.
 */
export function sumTransactionGroupsByCurrency(
  groups: TransactionGroup[],
  currencyByAccountId: Map<string, string>
): TransactionTotals {
  const totals = new Map<string, CurrencyTotals>();
  let count = 0;

  for (const group of groups) {
    const currency = currencyByAccountId.get(group.accountId);
    if (!currency) continue;

    const entry = totals.get(currency) ?? {
      currency,
      income: 0,
      expenses: 0,
      count: 0,
    };
    const amount = group._sum.amount ?? 0;
    if (group.type === TransactionType.INCOME) entry.income += amount;
    else if (group.type === TransactionType.EXPENSE) entry.expenses += amount;
    entry.count += group._count._all;
    count += group._count._all;
    totals.set(currency, entry);
  }

  return {
    count,
    currencies: [...totals.values()]
      .map((entry) => ({
        ...entry,
        income: roundToCents(entry.income),
        expenses: roundToCents(entry.expenses),
      }))
      .sort(byUsageThenName),
  };
}

/** The balance of every account of one currency. */
export type CurrencyBalance = {
  currency: string;
  balance: number;
  /** Accounts in this currency. */
  count: number;
};

/** Shape of `db.financialAccount.groupBy({ by: ['currency'] })` rows. */
export type AccountCurrencyGroup = {
  currency: string;
  _sum: { balance: number | null };
  _count: { _all: number };
};

/** One balance per currency, the currency with the most accounts first. */
export function toCurrencyBalances(
  groups: AccountCurrencyGroup[]
): CurrencyBalance[] {
  return groups
    .map((group) => ({
      currency: group.currency,
      balance: roundToCents(group._sum.balance ?? 0),
      count: group._count._all,
    }))
    .sort(byUsageThenName);
}
