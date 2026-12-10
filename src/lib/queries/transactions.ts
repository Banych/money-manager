import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { Prisma, Transaction, TransactionType } from '@/generated/prisma';
import { db } from '@/lib/db';
import { authorSelect, TransactionAuthor } from '@/lib/author';
import { MoneyAsNumber, moneyToNumber, toJsonMoney, ZERO } from '@/lib/money';
import { dayRange, localDay, weekRange } from '@/lib/time-zone';
import {
  CurrencyBalance,
  CurrencyCategoryTotals,
  sumCategoryGroupsByCurrency,
  sumTransactionGroupsByCurrency,
  toCurrencyBalances,
  TransactionTotals,
} from '@/lib/transactions/totals';
import { notTransferSide } from '@/lib/transactions/transfer-side';

export interface TransactionListParams {
  accountId?: string;
  householdId: string;
  page?: number;
  limit?: number;
  type?: TransactionType;
  category?: string;
  /** Entries with no category; wins over `category`. */
  uncategorized?: boolean;
  /**
   * The account's currency; {@link getAllTransactions} and
   * {@link getWeekTotals} apply it, {@link getAccountTransactions} does not.
   * The account page narrows {@link getAllTransactions} with `accountId`.
   */
  currency?: string;
  from?: Date;
  to?: Date;
  search?: string;
  /**
   * Leave transfer sides out of the list itself (Home's latest entries);
   * {@link getAllTransactions} only.
   */
  excludeTransfers?: boolean;
}

/** The transfer a listed entry is a side of, for the row to show. */
export interface ListTransfer {
  id: string;
  direction: 'out' | 'in';
  /** The other side's account; null once that account is deleted. */
  otherAccountName: string | null;
}

const listTransferOutSelect = {
  select: {
    id: true,
    inSide: { select: { account: { select: { name: true } } } },
  },
} as const;
const listTransferInSelect = {
  select: {
    id: true,
    outSide: { select: { account: { select: { name: true } } } },
  },
} as const;

type OtherSide = { account: { name: string } } | null;

/** The transfer of a row read with the list's include, or null. */
export function toListTransfer(row: {
  transferOut?: { id: string; inSide: OtherSide } | null;
  transferIn?: { id: string; outSide: OtherSide } | null;
}): ListTransfer | null {
  if (row.transferOut) {
    return {
      id: row.transferOut.id,
      direction: 'out',
      otherAccountName: row.transferOut.inSide?.account.name ?? null,
    };
  }
  if (row.transferIn) {
    return {
      id: row.transferIn.id,
      direction: 'in',
      otherAccountName: row.transferIn.outSide?.account.name ?? null,
    };
  }
  return null;
}

/** A list row as the client gets it: money as numbers, the transfer named. */
function toListItem<
  T extends Parameters<typeof toListTransfer>[0] & { amount: Prisma.Decimal },
>(
  row: T
): MoneyAsNumber<Omit<T, 'transferOut' | 'transferIn'>> & {
  transfer: ListTransfer | null;
} {
  const { transferOut, transferIn, ...rest } = row;
  return Object.assign(toJsonMoney(rest), {
    transfer: toListTransfer({ transferOut, transferIn }),
  });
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
  transfer: ListTransfer | null;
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
        transferOut: listTransferOutSelect,
        transferIn: listTransferInSelect,
      },
      orderBy: { date: 'desc' },
      skip,
      take: limit,
    }),
    db.transaction.count({ where }),
  ]);

  return {
    data: data.map(toListItem),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit) || 1,
  };
}

/**
 * The household-wide list's filters: the household through each row's
 * account, then the list's own. The list, its day totals and the monthly
 * report's links all go through this, so their sums agree. A type filter
 * leaves transfer sides out (they are neither spending nor income), and so
 * does `uncategorized` (a side has no category); the unfiltered list shows
 * them. No category is null or `''`, as the report's "No category" row
 * sums them.
 */
export function transactionListWhere(
  params: Omit<TransactionListParams, 'page' | 'limit'>
): Prisma.TransactionWhereInput {
  return {
    // One account (the account page) still keeps the household check below:
    // another household's account id matches nothing.
    ...(params.accountId ? { accountId: params.accountId } : {}),
    account: {
      householdId: params.householdId,
      ...(params.currency ? { currency: params.currency } : {}),
    },
    ...(params.type ? { type: params.type } : {}),
    ...(params.uncategorized
      ? { OR: [{ category: null }, { category: '' }] }
      : params.category
        ? { category: params.category }
        : {}),
    ...(params.search
      ? { description: { contains: params.search, mode: 'insensitive' } }
      : {}),
    ...(params.from || params.to
      ? {
          date: {
            ...(params.from ? { gte: params.from } : {}),
            ...(params.to ? { lte: params.to } : {}),
          },
        }
      : {}),
    ...(leavesOutTransfers(params) ? notTransferSide : {}),
  };
}

/** Whether {@link transactionListWhere} already leaves transfer sides out. */
function leavesOutTransfers(params: {
  type?: TransactionType;
  uncategorized?: boolean;
}): boolean {
  return Boolean(params.type || params.uncategorized);
}

/**
 * Income and expenses per currency of every row under `where`, summed in
 * the database by account and type, each account's currency read under the
 * household. Shared by the period totals and the list's total.
 */
async function sumTotalsWhere(
  where: Prisma.TransactionWhereInput,
  householdId: string
): Promise<TransactionTotals> {
  const groups = await db.transaction.groupBy({
    by: ['accountId', 'type'],
    where,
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

/** One day's total in one currency, the day in the phone's zone. */
export interface DayTotal {
  /** `YYYY-MM-DD` */
  day: string;
  currency: string;
  expenses: number;
  income: number;
}

/**
 * The whole total of each of `days` (in `zone`) under the list's `where`,
 * per currency, newest day first. It reads every row from the first day's
 * start to the last day's end, unpaged, so a day split across two pages of
 * the list still gets its full total. `excludeTransfers` leaves transfer
 * sides out (household-wide totals); an account's own keep them.
 */
async function getDayTotals(
  where: Prisma.TransactionWhereInput,
  days: string[],
  zone: string,
  excludeTransfers: boolean
): Promise<DayTotal[]> {
  if (days.length === 0) return [];
  const sorted = [...days].sort();
  const rows = await db.transaction.findMany({
    where: {
      AND: [
        where,
        {
          date: {
            gte: dayRange(sorted[0], zone).from,
            lte: dayRange(sorted[sorted.length - 1], zone).to,
          },
        },
        // Last, so AND[0] stays the list's where.
        ...(excludeTransfers ? [notTransferSide] : []),
      ],
    },
    select: {
      amount: true,
      type: true,
      date: true,
      account: { select: { currency: true } },
    },
  });

  const wanted = new Set(days);
  const sums = new Map<
    string,
    {
      day: string;
      currency: string;
      expenses: Prisma.Decimal;
      income: Prisma.Decimal;
    }
  >();
  for (const row of rows) {
    const day = localDay(row.date, zone);
    if (!wanted.has(day)) continue;
    const currency = row.account.currency;
    const key = `${day} ${currency}`;
    const entry = sums.get(key) ?? {
      day,
      currency,
      expenses: ZERO,
      income: ZERO,
    };
    if (row.type === TransactionType.INCOME) {
      entry.income = entry.income.plus(row.amount);
    } else {
      entry.expenses = entry.expenses.plus(row.amount);
    }
    sums.set(key, entry);
  }

  return [...sums.values()]
    .sort(
      (a, b) =>
        b.day.localeCompare(a.day) || a.currency.localeCompare(b.currency)
    )
    .map((entry) => ({
      day: entry.day,
      currency: entry.currency,
      expenses: moneyToNumber(entry.expenses),
      income: moneyToNumber(entry.income),
    }));
}

export async function getAllTransactions(
  params: TransactionListParams & {
    /**
     * The phone's zone, already checked by `resolveTimeZone()`; given, the
     * result carries each listed day's total (`days`).
     */
    timeZone?: string;
    /**
     * Page 1 also carries the whole filtered list's total per currency
     * (`totals`), transfer sides left out household-wide as the day totals
     * do (the Spending list's total line).
     */
    withTotals?: boolean;
  }
): Promise<
  TransactionListResult & { days?: DayTotal[]; totals?: TransactionTotals }
> {
  const page = params.page && params.page > 0 ? params.page : 1;
  const limit =
    params.limit && params.limit > 0 ? Math.min(params.limit, 100) : 20;
  const skip = (page - 1) * limit;
  const where = params.excludeTransfers
    ? { ...transactionListWhere(params), ...notTransferSide }
    : transactionListWhere(params);

  // An account's own totals count its transfers; household-wide ones do
  // not. With a type or no category the list's where leaves them out
  // already.
  const excludeTransfers = !params.accountId && !leavesOutTransfers(params);

  const [data, total, totals] = await Promise.all([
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
        transferOut: listTransferOutSelect,
        transferIn: listTransferInSelect,
      },
      orderBy: [{ date: 'desc' }, { id: 'desc' }],
      skip,
      take: limit,
    }),
    db.transaction.count({ where }),
    params.withTotals && page === 1
      ? sumTotalsWhere(
          excludeTransfers ? { AND: [where, notTransferSide] } : where,
          params.householdId
        )
      : undefined,
  ]);

  const result = {
    data: data.map(toListItem),
    total,
    page,
    limit,
    pages: Math.ceil(total / limit) || 1,
    ...(totals ? { totals } : {}),
  };
  if (!params.timeZone) return result;

  const zone = params.timeZone;
  const days = [...new Set(data.map((row) => localDay(row.date, zone)))];
  return {
    ...result,
    days: await getDayTotals(where, days, zone, excludeTransfers),
  };
}

/** One category's total on one day of a week, in one currency. */
export interface WeekDayTotal {
  /** `YYYY-MM-DD` in the phone's zone. */
  day: string;
  currency: string;
  category: string | null;
  total: number;
  /** Entries summed into `total`. */
  count: number;
}

export interface WeekTotals {
  /** The week's Monday, `YYYY-MM-DD`. */
  week: string;
  /** What the bars count: income under the Income filter, else expenses. */
  type: TransactionType;
  days: WeekDayTotal[];
}

/**
 * What the week strip counts: the type filter's when set; else income for an
 * income-only category (the list's "All" type keeps a picked "Salary"),
 * else expenses.
 */
export function weekStripType(filters: {
  type?: TransactionType;
  category?: string;
}): TransactionType {
  if (filters.type) return filters.type;
  const { INCOME, EXPENSE } = DEFAULT_CATEGORIES;
  return filters.category &&
    INCOME.includes(filters.category) &&
    !EXPENSE.includes(filters.category)
    ? TransactionType.INCOME
    : TransactionType.EXPENSE;
}

/**
 * The Spending week strip: the week starting on `week` (a Monday, in
 * `zone`), per day, currency and category, under the list's own filters, so
 * a bar and the list agree. One read of the week's rows, summed in
 * `Decimal`, as the list's day totals are; the zone never reaches SQL.
 */
export async function getWeekTotals(
  params: Omit<TransactionListParams, 'accountId' | 'page' | 'limit'> & {
    week: string;
    /** The phone's zone, already checked by `resolveTimeZone()`. */
    timeZone: string;
  }
): Promise<WeekTotals> {
  const { week, timeZone: zone, ...filters } = params;
  const type = weekStripType(filters);
  const { from, to } = weekRange(week, zone);
  const rows = await db.transaction.findMany({
    where: {
      AND: [
        transactionListWhere({ ...filters, type }),
        { date: { gte: from, lte: to } },
      ],
    },
    select: {
      amount: true,
      category: true,
      date: true,
      account: { select: { currency: true } },
    },
  });

  const sums = new Map<
    string,
    Omit<WeekDayTotal, 'total'> & { total: Prisma.Decimal }
  >();
  for (const row of rows) {
    const day = localDay(row.date, zone);
    const currency = row.account.currency;
    const key = JSON.stringify([day, currency, row.category]);
    const entry = sums.get(key) ?? {
      day,
      currency,
      category: row.category,
      total: ZERO,
      count: 0,
    };
    entry.total = entry.total.plus(row.amount);
    entry.count += 1;
    sums.set(key, entry);
  }

  return {
    week,
    type,
    days: [...sums.values()]
      .sort(
        (a, b) =>
          a.day.localeCompare(b.day) ||
          a.currency.localeCompare(b.currency) ||
          (a.category ?? '').localeCompare(b.category ?? '')
      )
      .map((entry) => ({ ...entry, total: moneyToNumber(entry.total) })),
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
  return sumTotalsWhere(
    {
      account: { householdId },
      date: { gte: from, lte: to },
      ...notTransferSide,
    },
    householdId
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
    where: {
      account: { householdId },
      date: { gte: from, lte: to },
      ...notTransferSide,
    },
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
