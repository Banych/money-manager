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
import { enqueue, onlyQueued } from '@/lib/shopping/offline-queue';
import type { StoredTripJson } from '@/lib/shopping/finish-trip';
import { lineRemovedMessage } from '@/lib/shopping/receipt-form';
import { shouldQueue } from '@/lib/shopping/offline-sync';
import { retryShoppingChange } from '@/lib/shopping/query-sync';
import { queueStore } from '@/lib/shopping/queue-store';
import { flushShoppingQueue } from '@/hooks/useOfflineQueue';
import { isOnline, mustQueue } from '@/hooks/useShoppingList';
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

/**
 * Finishes a trip. Without signal (or with earlier changes still waiting),
 * a trip that logs its payment waits in the queue and answers `id: null`;
 * attaching needs the server's list of expenses, so it is refused offline.
 * `stored` comes with a trip an earlier try had saved.
 */
export function useFinishTrip(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'finish'],
    meta: { onlyQueued: onlyQueued.finish },
    networkMode: 'always',
    retry: retryShoppingChange,
    mutationFn: async ({
      input,
      shopName,
    }: {
      input: FinishTripInput & { clientId: string };
      shopName: string;
    }): Promise<{ id: string | null; stored?: StoredTripJson }> => {
      const queue = () => {
        if (input.payment.mode !== 'log') {
          throw new Error('No signal: choose "Log it now" instead.');
        }
        queueStore.update(userId, (state) =>
          enqueue(state, {
            // The trip's own id, which the server keeps on the expense it
            // logs: given up on, "Log as expense" sends it.
            id: input.clientId,
            at: new Date().toISOString(),
            type: 'finish',
            input,
            shopName,
          })
        );
        return { id: null };
      };
      // Attaching needs the server now; while online with earlier changes
      // waiting, send those first so the finish takes their ticks.
      if (input.payment.mode === 'attach' && isOnline() && mustQueue(userId)) {
        await flushShoppingQueue(queryClient, userId);
        if (mustQueue(userId)) {
          throw new Error(
            'Changes made without signal are still being sent; try again in a moment, or choose "Log it now".'
          );
        }
      }
      if (mustQueue(userId)) return queue();
      try {
        return await finishTripRequest(input);
      } catch (error) {
        if (shouldQueue(error, isOnline())) return queue();
        throw error;
      }
    },
    onSuccess: ({ id }) => {
      if (id === null) {
        // Queued: send whatever can go now (earlier changes first).
        void flushShoppingQueue(queryClient, userId);
        return;
      }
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
    mutationFn: ({ lineId }: { lineId: string; kindName: string }) =>
      deleteReceiptLine(lineId),
    // Here, not in mutate()'s callbacks: those are skipped once the row
    // unmounts, and the row goes as soon as the receipt refreshes.
    onSuccess: (_data, { kindName }) => {
      refreshAfterTripChange(queryClient, tripId);
      const { message, description } = lineRemovedMessage(kindName);
      toast.success(message, { description });
    },
    onError: (error) => toast.error(error.message),
  });
}
