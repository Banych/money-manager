import { Prisma, TransactionType } from '@/generated/prisma';
import { moneyToNumber, ZERO } from '@/lib/money';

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
  _sum: { amount: Prisma.Decimal | null };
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
  type Sums = Omit<CurrencyTotals, 'income' | 'expenses'> & {
    income: Prisma.Decimal;
    expenses: Prisma.Decimal;
  };
  const totals = new Map<string, Sums>();
  let count = 0;

  for (const group of groups) {
    const currency = currencyByAccountId.get(group.accountId);
    if (!currency) continue;

    const entry = totals.get(currency) ?? {
      currency,
      income: ZERO,
      expenses: ZERO,
      count: 0,
    };
    const amount = group._sum.amount ?? ZERO;
    if (group.type === TransactionType.INCOME) {
      entry.income = entry.income.plus(amount);
    } else if (group.type === TransactionType.EXPENSE) {
      entry.expenses = entry.expenses.plus(amount);
    }
    entry.count += group._count._all;
    count += group._count._all;
    totals.set(currency, entry);
  }

  return {
    count,
    currencies: [...totals.values()]
      .map((entry) => ({
        ...entry,
        income: moneyToNumber(entry.income),
        expenses: moneyToNumber(entry.expenses),
      }))
      .sort(byUsageThenName),
  };
}

/** One category's total in a month report; `category` null is "none". */
export type CategoryTotal = {
  category: string | null;
  total: number;
  count: number;
};

/** A currency's month: income and expenses, each by category. */
export type CurrencyCategoryTotals = {
  currency: string;
  /** Income minus expenses, computed in Decimal. */
  net: number;
  income: { total: number; categories: CategoryTotal[] };
  expenses: { total: number; categories: CategoryTotal[] };
};

/**
 * Shape of `db.transaction.groupBy({ by: ['accountId', 'type', 'category'] })`
 * rows.
 */
export type TransactionCategoryGroup = TransactionGroup & {
  category: string | null;
};

/**
 * Folds per-account, per-type, per-category sums into per-currency totals by
 * category, the largest first. Summed in Decimal; amounts in different
 * currencies are never added together.
 */
export function sumCategoryGroupsByCurrency(
  groups: TransactionCategoryGroup[],
  currencyByAccountId: Map<string, string>
): CurrencyCategoryTotals[] {
  type Side = Map<string | null, { total: Prisma.Decimal; count: number }>;
  const byCurrency = new Map<
    string,
    { income: Side; expenses: Side; count: number }
  >();

  for (const group of groups) {
    const currency = currencyByAccountId.get(group.accountId);
    if (!currency) continue;
    const entry = byCurrency.get(currency) ?? {
      income: new Map(),
      expenses: new Map(),
      count: 0,
    };
    const side =
      group.type === TransactionType.INCOME ? entry.income : entry.expenses;
    const category = group.category || null;
    const sums = side.get(category) ?? { total: ZERO, count: 0 };
    side.set(category, {
      total: sums.total.plus(group._sum.amount ?? ZERO),
      count: sums.count + group._count._all,
    });
    entry.count += group._count._all;
    byCurrency.set(currency, entry);
  }

  const sumOf = (side: Side) =>
    [...side.values()].reduce((sum, c) => sum.plus(c.total), ZERO);

  const toSide = (side: Side) => {
    const categories = [...side.entries()]
      .map(([category, sums]) => ({ category, ...sums }))
      .sort(
        (a, b) =>
          b.total.comparedTo(a.total) ||
          (a.category ?? '').localeCompare(b.category ?? '')
      );
    return {
      total: moneyToNumber(sumOf(side)),
      categories: categories.map((c) => ({
        category: c.category,
        total: moneyToNumber(c.total),
        count: c.count,
      })),
    };
  };

  return [...byCurrency.entries()]
    .map(([currency, entry]) => ({
      currency,
      count: entry.count,
      net: moneyToNumber(sumOf(entry.income).minus(sumOf(entry.expenses))),
      income: toSide(entry.income),
      expenses: toSide(entry.expenses),
    }))
    .sort(byUsageThenName)
    .map(({ currency, net, income, expenses }) => ({
      currency,
      net,
      income,
      expenses,
    }));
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
  _sum: { balance: Prisma.Decimal | null };
  _count: { _all: number };
};

/** One balance per currency, the currency with the most accounts first. */
export function toCurrencyBalances(
  groups: AccountCurrencyGroup[]
): CurrencyBalance[] {
  return groups
    .map((group) => ({
      currency: group.currency,
      balance: moneyToNumber(group._sum.balance ?? ZERO),
      count: group._count._all,
    }))
    .sort(byUsageThenName);
}
