import { Prisma, Transaction, TransactionType } from '@/generated/prisma';
import { db } from '@/lib/db';
import { authorSelect, TransactionAuthor } from '@/lib/author';
import { MoneyAsNumber, toJsonMoney } from '@/lib/money';
import {
  CurrencyBalance,
  CurrencyCategoryTotals,
  sumCategoryGroupsByCurrency,
  sumTransactionGroupsByCurrency,
  toCurrencyBalances,
  TransactionTotals,
} from '@/lib/transactions/totals';

export interface TransactionListParams {
  accountId?: string;
  householdId: string;
  page?: number;
  limit?: number;
  type?: TransactionType;
  category?: string;
  /** The account's currency; only {@link getAllTransactions} applies it. */
  currency?: string;
  from?: Date;
  to?: Date;
  search?: string;
}

/** A listed transaction, its amount a number (it is passed to the client). */
export type TransactionListItem = MoneyAsNumber<Transaction> & {
  account: {
    id: string;
    name: string;
    currency: string;
    type: string;
  };
  user: TransactionAuthor;
};

export interface TransactionListResult {
  data: TransactionListItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export async function getAccountTransactions(
  params: TransactionListParams
): Promise<TransactionListResult> {
  const { accountId, householdId } = params;

  if (!accountId) {
    throw new Error('accountId is required for getAccountTransactions');
  }

  const page = params.page && params.page > 0 ? params.page : 1;
  const limit =
    params.limit && params.limit > 0 ? Math.min(params.limit, 100) : 20;
  const skip = (page - 1) * limit;

  const where: Prisma.TransactionWhereInput = {
    accountId,
    account: { householdId },
    ...(params.type ? { type: params.type } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.search
      ? {
          description: {
            contains: params.search,
            mode: 'insensitive',
          },
        }
      : {}),
    ...(params.from || params.to
      ? {
          date: {
            ...(params.from ? { gte: params.from } : {}),
            ...(params.to ? { lte: params.to } : {}),
          },
        }
      : {}),
  } as const;

  const [data, total] = await Promise.all([
    db.transaction.findMany({
      where,
      include: {
        account: {
          select: {
            id: true,
            name: true,
            currency: true,
            type: true,
          },
        },
        user: authorSelect,
      },
      orderBy: { date: 'desc' },
      skip,
      take: limit,
    }),
    db.transaction.count({ where }),
  ]);

  return {
    data: toJsonMoney(data),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit) || 1,
  };
}

export async function getAllTransactions(
  params: Omit<TransactionListParams, 'accountId'>
): Promise<TransactionListResult> {
  const { householdId } = params;
  const page = params.page && params.page > 0 ? params.page : 1;
  const limit =
    params.limit && params.limit > 0 ? Math.min(params.limit, 100) : 20;
  const skip = (page - 1) * limit;

  const where: Prisma.TransactionWhereInput = {
    account: {
      householdId,
      ...(params.currency ? { currency: params.currency } : {}),
    },
    ...(params.type ? { type: params.type } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.search
      ? {
          description: {
            contains: params.search,
            mode: 'insensitive',
          },
        }
      : {}),
    ...(params.from || params.to
      ? {
          date: {
            ...(params.from ? { gte: params.from } : {}),
            ...(params.to ? { lte: params.to } : {}),
          },
        }
      : {}),
  } as const;

  const [data, total] = await Promise.all([
    db.transaction.findMany({
      where,
      include: {
        account: {
          select: {
            id: true,
            name: true,
            currency: true,
            type: true,
          },
        },
        user: authorSelect,
      },
      orderBy: { date: 'desc' },
      skip,
      take: limit,
    }),
    db.transaction.count({ where }),
  ]);

  return {
    data: toJsonMoney(data),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit) || 1,
  };
}

/**
 * Income and expenses per currency for every transaction of the household between
 * `from` and `to` (inclusive). Aggregated in the database, so no page size
 * applies.
 */
export async function getTransactionTotals(params: {
  householdId: string;
  from: Date;
  to: Date;
}): Promise<TransactionTotals> {
  const { householdId, from, to } = params;

  const groups = await db.transaction.groupBy({
    by: ['accountId', 'type'],
    where: { account: { householdId }, date: { gte: from, lte: to } },
    _sum: { amount: true },
    _count: { _all: true },
  });

  const accountIds = [...new Set(groups.map((group) => group.accountId))];
  const accounts = accountIds.length
    ? await db.financialAccount.findMany({
        where: { householdId, id: { in: accountIds } },
        select: { id: true, currency: true },
      })
    : [];

  return sumTransactionGroupsByCurrency(
    groups,
    new Map(accounts.map((account) => [account.id, account.currency]))
  );
}

/**
 * The household's income and expenses between `from` and `to` (inclusive),
 * per currency and category. Aggregated in the database, so no page size
 * applies; the same `where` as the transaction list with those dates, so
 * each total equals the list's sum.
 */
export async function getCategoryTotals(params: {
  householdId: string;
  from: Date;
  to: Date;
}): Promise<CurrencyCategoryTotals[]> {
  const { householdId, from, to } = params;

  const groups = await db.transaction.groupBy({
    by: ['accountId', 'type', 'category'],
    where: { account: { householdId }, date: { gte: from, lte: to } },
    _sum: { amount: true },
    _count: { _all: true },
  });

  const accountIds = [...new Set(groups.map((group) => group.accountId))];
  const accounts = accountIds.length
    ? await db.financialAccount.findMany({
        where: { householdId, id: { in: accountIds } },
        select: { id: true, currency: true },
      })
    : [];

  return sumCategoryGroupsByCurrency(
    groups,
    new Map(accounts.map((account) => [account.id, account.currency]))
  );
}

/** The summed balance of all the household's accounts, one entry per currency. */
export async function getBalanceTotals(
  householdId: string
): Promise<CurrencyBalance[]> {
  const groups = await db.financialAccount.groupBy({
    by: ['currency'],
    where: { householdId },
    _sum: { balance: true },
    _count: { _all: true },
  });

  return toCurrencyBalances(groups);
}
