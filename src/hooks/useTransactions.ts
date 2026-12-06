import { TransactionType } from '@/generated/prisma';
import { accountsKeys } from '@/hooks/useAccounts';
import { accountStatisticsKeys } from '@/hooks/useAccountStatistics';
import type { TransactionAuthor } from '@/lib/author';
import type { DayTotal, WeekTotals } from '@/lib/queries/transactions';
import { filtersToQuery, type SpendingFilters } from '@/lib/spending';
import { TransactionWithAccount } from '@/lib/db';
import { TransactionTotals } from '@/lib/transactions/totals';
import {
  CreateTransactionData,
  EditTransactionData,
} from '@/lib/validators/transaction.validator';
import {
  keepPreviousData,
  QueryOptions,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import type { TransactionJson } from '@/lib/money';

export const transactionsKeys = {
  all: ['transactions'] as const,
  lists: () => [...transactionsKeys.all, 'list'] as const,
  list: (accountId: string, params: Record<string, unknown>) =>
    [...transactionsKeys.lists(), { accountId, ...params }] as const,
  globalList: (params: Record<string, unknown>) =>
    [...transactionsKeys.lists(), 'global', params] as const,
  // Under lists() so every mutation that invalidates the lists refetches it.
  week: (params: Record<string, unknown>) =>
    [...transactionsKeys.lists(), 'week', params] as const,
  totals: (params: { from: string; to: string }) =>
    [...transactionsKeys.lists(), 'totals', params] as const,
  account: (accountId: string) =>
    [...transactionsKeys.all, 'account', accountId] as const,
  detail: (id: string) => [...transactionsKeys.all, 'detail', id] as const,
};

export interface UseTransactionsOptions {
  page?: number | string;
  limit?: number;
  type?: TransactionType;
  category?: string;
  /** The account's currency; only the household-wide list applies it. */
  currency?: string;
  /** One account's entries through the household-wide list (the account page). */
  accountId?: string;
  from?: Date;
  to?: Date;
  search?: string;
  enabled?: boolean;
}

export interface TransactionsListResponse {
  data: (TransactionJson & {
    account: {
      id: string;
      name: string;
      currency: string;
      type: string;
    };
    user?: TransactionAuthor;
  })[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  /** Each listed day's whole total (the Spending list's day headers). */
  days?: DayTotal[];
}

async function fetchAccountTransactions(
  accountId: string,
  params: UseTransactionsOptions
): Promise<TransactionsListResponse> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  if (params.type) search.set('type', params.type);
  if (params.category) search.set('category', params.category);
  if (params.search) search.set('search', params.search);
  if (params.from) search.set('from', params.from.toISOString());
  if (params.to) search.set('to', params.to.toISOString());

  const res = await fetch(
    `/api/accounts/${accountId}/transactions?${search.toString()}`
  );
  if (!res.ok) {
    throw new Error('Failed to fetch transactions');
  }
  return res.json();
}

async function fetchAllTransactions(
  params: UseTransactionsOptions
): Promise<TransactionsListResponse> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  if (params.type) search.set('type', params.type);
  if (params.category) search.set('category', params.category);
  if (params.currency) search.set('currency', params.currency);
  if (params.accountId) search.set('accountId', params.accountId);
  if (params.search) search.set('search', params.search);
  if (params.from) search.set('from', params.from.toISOString());
  if (params.to) search.set('to', params.to.toISOString());

  const res = await fetch(`/api/transactions?${search.toString()}`);
  if (!res.ok) {
    throw new Error('Failed to fetch transactions');
  }
  return res.json();
}

export function useAccountTransactions(
  accountId: string,
  options: UseTransactionsOptions = {}
) {
  return useQuery({
    // Spread only defined primitives into key to avoid unstable refs
    queryKey: transactionsKeys.list(accountId, {
      page: options.page,
      limit: options.limit,
      type: options.type,
      category: options.category,
      from: options.from?.toISOString(),
      to: options.to?.toISOString(),
    } as Record<string, unknown>),
    queryFn: () => fetchAccountTransactions(accountId, options),
    enabled: !!accountId && (options.enabled ?? true),
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

export function useAllTransactions(
  options: UseTransactionsOptions = {},
  queryInitialOptions: QueryOptions<TransactionsListResponse, Error> = {}
) {
  return useQuery({
    queryKey: transactionsKeys.globalList({
      page: options.page,
      limit: options.limit,
      type: options.type,
      category: options.category,
      currency: options.currency,
      from: options.from?.toISOString(),
      to: options.to?.toISOString(),
    } as Record<string, unknown>),
    queryFn: () => fetchAllTransactions(options),
    enabled: options.enabled ?? true,
    staleTime: 5 * 60 * 1000, // 5 minutes
    ...queryInitialOptions,
  });
}

async function fetchTransactionTotals(
  from: Date,
  to: Date
): Promise<TransactionTotals> {
  const search = new URLSearchParams({
    from: from.toISOString(),
    to: to.toISOString(),
  });
  const res = await fetch(`/api/transactions/totals?${search.toString()}`);
  if (!res.ok) {
    throw new Error('Failed to fetch transaction totals');
  }
  return res.json();
}

/** Income and expenses per currency between `from` and `to`, unpaged. */
export function useTransactionTotals(
  from: Date,
  to: Date,
  initialData?: TransactionTotals
) {
  return useQuery({
    queryKey: transactionsKeys.totals({
      from: from.toISOString(),
      to: to.toISOString(),
    }),
    queryFn: () => fetchTransactionTotals(from, to),
    staleTime: 5 * 60 * 1000, // 5 minutes
    initialData,
  });
}

type InfiniteListFilters = Omit<UseTransactionsOptions, 'page' | 'enabled'> & {
  limit: number;
};

/**
 * The cache key of a paged list. It carries the account, so the account
 * page's list never shares an entry with Spending's.
 */
export function infiniteListKey(filters: InfiniteListFilters) {
  return transactionsKeys.globalList({
    infinite: true,
    limit: filters.limit,
    type: filters.type,
    category: filters.category,
    currency: filters.currency,
    accountId: filters.accountId,
    search: filters.search,
    from: filters.from?.toISOString(),
    to: filters.to?.toISOString(),
  });
}

/**
 * The household-wide list, page after page (the Spending list, and one
 * account's entries with `accountId`). The server's
 * first page is used only for the filters it was rendered with; other
 * filters fetch their own.
 */
export function useInfiniteAllTransactions(
  filters: InfiniteListFilters,
  initialPage?: TransactionsListResponse,
  /** When the server read `initialPage`; without it, a cache entry rebuilt
   * from that page later would count as fresh. */
  initialPageAt?: number
) {
  return useInfiniteQuery({
    queryKey: infiniteListKey(filters),
    queryFn: ({ pageParam }) =>
      fetchAllTransactions({ ...filters, page: String(pageParam) }),
    initialPageParam: 1,
    getNextPageParam: (lastPage, _pages, lastPageParam) =>
      lastPage.data.length < filters.limit ? undefined : lastPageParam + 1,
    initialData: initialPage
      ? { pages: [initialPage], pageParams: [1] }
      : undefined,
    initialDataUpdatedAt: initialPageAt,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

async function fetchWeekTotals(
  filters: SpendingFilters,
  week: string
): Promise<WeekTotals> {
  const query = filtersToQuery(filters);
  const res = await fetch(
    `/api/transactions/week?week=${week}${query ? `&${query}` : ''}`
  );
  if (!res.ok) {
    throw new Error('Failed to fetch week totals');
  }
  return res.json();
}

/**
 * The Spending week strip's totals for the week starting on `week`, under
 * the list's filters. The previous week's bars stay up while the next one
 * loads.
 */
export function useWeekTotals(
  filters: SpendingFilters,
  week: string,
  /** Part of the key: the same week splits into other days in another zone. */
  timeZone: string,
  initialWeek?: WeekTotals,
  /** When the server read `initialWeek`. */
  initialWeekAt?: number
) {
  return useQuery({
    queryKey: transactionsKeys.week({
      week,
      timeZone,
      query: filtersToQuery(filters),
    }),
    queryFn: () => fetchWeekTotals(filters, week),
    initialData: initialWeek,
    initialDataUpdatedAt: initialWeekAt,
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000, // 5 minutes
  });
}

// Create transaction request
async function createTransaction(
  data: CreateTransactionData
): Promise<TransactionJson> {
  const response = await fetch('/api/transactions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to create transaction');
  }
  return response.json();
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createTransaction,
    onSuccess: (newTransaction, variables) => {
      // Invalidate account list (balance, lastActivity, etc.)
      queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
      // Invalidate transactions lists (all variations)
      queryClient.invalidateQueries({ queryKey: transactionsKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: accountsKeys.detail(newTransaction.accountId),
      });
      // Invalidate statistics for that account
      queryClient.invalidateQueries({
        queryKey: accountStatisticsKeys.detail(variables.accountId),
      });
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : 'Failed to create transaction'
      );
    },
  });
}

// Refresh helper
export function useRefreshTransactions() {
  const queryClient = useQueryClient();
  return (accountId?: string) => {
    queryClient.invalidateQueries({ queryKey: transactionsKeys.lists() });
    if (accountId) {
      queryClient.invalidateQueries({
        queryKey: transactionsKeys.account(accountId),
      });
      queryClient.invalidateQueries({
        queryKey: accountStatisticsKeys.detail(accountId),
      });
    }
    queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
  };
}

// Get single transaction
async function fetchTransaction(id: string): Promise<TransactionWithAccount> {
  const response = await fetch(`/api/transactions/${id}`);
  if (!response.ok) {
    throw new Error('Failed to fetch transaction');
  }
  return response.json();
}

export function useTransaction(
  id: string,
  enabled = true,
  queryInitialOptions: QueryOptions<TransactionWithAccount, Error> = {}
) {
  return useQuery({
    queryKey: transactionsKeys.detail(id),
    queryFn: () => fetchTransaction(id),
    enabled: !!id && enabled,
    staleTime: 5 * 60 * 1000, // 5 minutes
    ...queryInitialOptions,
  });
}

// Update transaction request
async function updateTransaction(
  data: EditTransactionData
): Promise<TransactionJson> {
  const { id, ...updateData } = data;
  const response = await fetch(`/api/transactions/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updateData),
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to update transaction');
  }
  return response.json();
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateTransaction,
    onSuccess: (updatedTransaction) => {
      // Invalidate and update related queries
      queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
      queryClient.invalidateQueries({ queryKey: transactionsKeys.lists() });
      // Every account, not only the transaction's: a move changes the balance
      // and statistics of the account it left as well.
      queryClient.invalidateQueries({ queryKey: accountsKeys.details() });
      queryClient.invalidateQueries({ queryKey: accountStatisticsKeys.all });
      queryClient.setQueryData(
        transactionsKeys.detail(updatedTransaction.id),
        updatedTransaction
      );

      toast.success('Transaction updated successfully');
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : 'Failed to update transaction'
      );
    },
  });
}

// Delete transaction request
async function deleteTransaction(id: string): Promise<{ success: boolean }> {
  const response = await fetch(`/api/transactions/${id}`, {
    method: 'DELETE',
  });
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || 'Failed to delete transaction');
  }
  return response.json();
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: deleteTransaction,
    onSuccess: (_, deletedId) => {
      // Get transaction data from cache before removing it
      const transaction = queryClient.getQueryData(
        transactionsKeys.detail(deletedId)
      ) as TransactionJson | undefined;

      // Invalidate related queries
      queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
      queryClient.invalidateQueries({ queryKey: transactionsKeys.lists() });

      if (transaction) {
        queryClient.invalidateQueries({
          queryKey: accountsKeys.detail(transaction.accountId),
        });
        queryClient.invalidateQueries({
          queryKey: accountStatisticsKeys.detail(transaction.accountId),
        });
      }

      // Remove the deleted transaction from cache
      queryClient.removeQueries({
        queryKey: transactionsKeys.detail(deletedId),
      });

      toast.success('Transaction deleted successfully');
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : 'Failed to delete transaction'
      );
    },
  });
}
