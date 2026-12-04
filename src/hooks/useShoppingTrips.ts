import { accountStatisticsKeys } from '@/hooks/useAccountStatistics';
import { accountsKeys } from '@/hooks/useAccounts';
import { transactionsKeys } from '@/hooks/useTransactions';
import type {
  PendingTripJson,
  TripReceiptJson,
} from '@/lib/queries/shopping-trips';
import {
  addReceiptLine,
  deleteReceiptLine,
  fetchAttachableExpenses,
  fetchPendingTrips,
  fetchProducts,
  fetchReceipt,
  fetchShops,
  finishTripRequest,
  shoppingKeys,
  undoTripRequest,
  updateReceiptLine,
} from '@/lib/shopping/client';
import { retryShoppingChange } from '@/lib/shopping/query-sync';
import type {
  AddLineInput,
  FinishTripInput,
  UpdateLineInput,
} from '@/lib/validators/shopping.validator';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';

/** After a trip or its receipt changes: the list, trips, and the money. */
const refreshAfterTripChange = (queryClient: QueryClient, tripId?: string) => {
  void queryClient.invalidateQueries({ queryKey: shoppingKeys.list() });
  void queryClient.invalidateQueries({ queryKey: shoppingKeys.pendingTrips() });
  void queryClient.invalidateQueries({ queryKey: shoppingKeys.expenses() });
  if (tripId) {
    void queryClient.invalidateQueries({
      queryKey: shoppingKeys.receipt(tripId),
    });
  }
};

/** Finishing logs an expense: balances and transaction lists change too. */
const refreshMoney = (queryClient: QueryClient) => {
  void queryClient.invalidateQueries({ queryKey: accountsKeys.all });
  void queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
  void queryClient.invalidateQueries({ queryKey: accountStatisticsKeys.all });
};

export function usePendingTrips(initialData?: PendingTripJson[]) {
  return useQuery({
    queryKey: shoppingKeys.pendingTrips(),
    queryFn: fetchPendingTrips,
    initialData,
  });
}

export function useAttachableExpenses(enabled: boolean) {
  return useQuery({
    queryKey: shoppingKeys.expenses(),
    queryFn: fetchAttachableExpenses,
    enabled,
  });
}

export function useShops(enabled = true) {
  return useQuery({
    queryKey: shoppingKeys.shops(),
    queryFn: fetchShops,
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** A kind's products, for picking a brand; nothing is asked without a kind. */
export function useProducts(kindId: string | null) {
  return useQuery({
    queryKey: shoppingKeys.products(kindId ?? ''),
    queryFn: () => fetchProducts(kindId!),
    enabled: kindId !== null,
    staleTime: 60 * 1000,
  });
}

export function useReceipt(tripId: string, initialData?: TripReceiptJson) {
  return useQuery({
    queryKey: shoppingKeys.receipt(tripId),
    queryFn: () => fetchReceipt(tripId),
    initialData,
  });
}

export function useFinishTrip() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'finish'],
    retry: retryShoppingChange,
    mutationFn: (input: FinishTripInput) => finishTripRequest(input),
    onSuccess: ({ id }) => {
      refreshAfterTripChange(queryClient, id);
      void queryClient.invalidateQueries({ queryKey: shoppingKeys.shops() });
      refreshMoney(queryClient);
    },
    onError: (error) => {
      // A refused attach usually means the list is stale (the partner
      // attached that expense first).
      void queryClient.invalidateQueries({ queryKey: shoppingKeys.expenses() });
      toast.error(error.message);
    },
  });
}

export function useUndoTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'undo', tripId],
    retry: retryShoppingChange,
    mutationFn: () => undoTripRequest(tripId),
    onSuccess: () => {
      refreshAfterTripChange(queryClient);
      queryClient.removeQueries({ queryKey: shoppingKeys.receipt(tripId) });
      toast('Trip undone: its items are back on the list.', {
        description:
          'The expense stays; delete it from Transactions if it was wrong.',
      });
    },
    onError: (error) => toast.error(error.message),
  });
}

/** Saves one line; each line saves on its own (spec flow 4). */
export function useUpdateLine(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'line', tripId],
    retry: retryShoppingChange,
    mutationFn: ({ lineId, data }: { lineId: string; data: UpdateLineInput }) =>
      updateReceiptLine(lineId, data),
    onSuccess: () => refreshAfterTripChange(queryClient, tripId),
    onError: (error) => toast.error(error.message),
  });
}

export function useAddLine(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'line', tripId],
    // Not retried: a line has no clientId, so a retry after a lost answer
    // would add it twice.
    retry: false,
    mutationFn: (data: AddLineInput) => addReceiptLine(tripId, data),
    onSuccess: () => refreshAfterTripChange(queryClient, tripId),
    onError: (error) => toast.error(error.message),
  });
}

export function useDeleteLine(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'line', tripId],
    retry: retryShoppingChange,
    mutationFn: (lineId: string) => deleteReceiptLine(lineId),
    onSuccess: () => refreshAfterTripChange(queryClient, tripId),
    onError: (error) => toast.error(error.message),
  });
}
