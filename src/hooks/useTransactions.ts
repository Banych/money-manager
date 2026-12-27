import { TransactionType } from '@/generated/prisma';
import { accountsKeys } from '@/hooks/useAccounts';
import type { TransactionAuthor } from '@/lib/author';
import type { DayTotal, WeekTotals } from '@/lib/queries/transactions';
import type { TransactionTotals } from '@/lib/transactions/totals';
import {
  type EntryTransfer,
  filtersToQuery,
  nextListPage,
  type SpendingFilters,
} from '@/lib/spending';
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
import {
  ENTRY_SEND_OPTIONS,
  formQueues,
  postEntry,
} from '@/lib/transactions/entry-client';
import { keepOnLeave } from '@/lib/transactions/keep-entry';

export const transactionsKeys = {
  all: ['transactions'] as const,
  lists: () => [...transactionsKeys.all, 'list'] as const,
  globalList: (params: Record<string, unknown>) =>
    [...transactionsKeys.lists(), 'global', params] as const,
  // Under lists() so every mutation that invalidates the lists refetches it.
  week: (params: Record<string, unknown>) =>
    [...transactionsKeys.lists(), 'week', params] as const,
  account: (accountId: string) =>
    [...transactionsKeys.all, 'account', accountId] as const,
  detail: (id: string) => [...transactionsKeys.all, 'detail', id] as const,
};

export interface UseTransactionsOptions {
  page?: number | string;
  limit?: number;
  type?: TransactionType;
  category?: string;
  /** Entries with no category, sent as `uncategorized=1`. */
  uncategorized?: boolean;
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
    /** The transfer this row is a side of, else null. */
    transfer?: EntryTransfer | null;
  })[];
  total: number;
  page: number;
  limit: number;
  pages: number;
  /** Each listed day's whole total (the Spending list's day headers). */
  days?: DayTotal[];
  /** Page 1 of the household list: the whole filtered list's total. */
  totals?: TransactionTotals;
}

async function fetchAllTransactions(
  params: UseTransactionsOptions
): Promise<TransactionsListResponse> {
  const search = new URLSearchParams();
  if (params.page) search.set('page', String(params.page));
  if (params.limit) search.set('limit', String(params.limit));
  if (params.type) search.set('type', params.type);
  if (params.category) search.set('category', params.category);
  if (params.uncategorized) search.set('uncategorized', '1');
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
      uncategorized: options.uncategorized,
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

type InfiniteListFilters = Omit<UseTransactionsOptions, 'page' | 'enabled'> & {
  limit: number;
  /** The phone's zone, which the server's day totals are split in (the
   * `tz` cookie): part of the key, so a zone change fetches again. */
  timeZone?: string;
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
    uncategorized: filters.uncategorized,
    currency: filters.currency,
    accountId: filters.accountId,
    search: filters.search,
    from: filters.from?.toISOString(),
    to: filters.to?.toISOString(),
    timeZone: filters.timeZone,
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
    getNextPageParam: (lastPage) => nextListPage(lastPage),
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

/** The "+" form's sends: one in flight is in no queue yet (sign-out counts it). */
export const createEntryKey = ['transactions', 'create-entry'] as const;

/**
 * Logs an entry (`postEntry()`, with its time limit), sent once. With `queue`, an
 * entry that got no answer (`formQueues()`) is handed to it instead of an
 * error toast, and one still being sent when the page is left
 * (`keepOnLeave()`). It runs here, at the mutation's level, because the caller's
 * per-call callbacks are skipped once its component unmounts (a modal
 * closed while the send spins). Every other caller (the shopping page's
 * "Log as expense") toasts every failure.
 */
export function useCreateTransaction(
  options: {
    queue?: (input: CreateTransactionData) => void;
    /** The caller's toast for a saved entry, also after it unmounted. */
    saved?: (input: CreateTransactionData) => void;
  } = {}
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: options.queue ? createEntryKey : undefined,
    mutationFn: (data: CreateTransactionData) => {
      const { queue } = options;
      const send = postEntry(data);
      return queue ? keepOnLeave(send, () => queue(data)) : send;
    },
    ...ENTRY_SEND_OPTIONS,
    onSuccess: (newTransaction, input) => {
      options.saved?.(input);
      // Invalidate account list (balance, lastActivity, etc.)
      queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
      // Invalidate transactions lists (all variations)
      queryClient.invalidateQueries({ queryKey: transactionsKeys.lists() });
      queryClient.invalidateQueries({
        queryKey: accountsKeys.detail(newTransaction.accountId),
      });
    },
    onError: (error, input) => {
      if (options.queue && formQueues(error)) {
        options.queue(input);
        return;
      }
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
    }
    queryClient.invalidateQueries({ queryKey: accountsKeys.lists() });
  };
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
      // of the account it left as well.
      queryClient.invalidateQueries({ queryKey: accountsKeys.details() });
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
