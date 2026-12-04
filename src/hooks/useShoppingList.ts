import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import {
  addListItem,
  deleteListItem,
  fetchCategories,
  fetchKindSuggestions,
  fetchShoppingList,
  setItemChecked,
  shoppingKeys,
  ShoppingRequestError,
} from '@/lib/shopping/client';
import {
  dropLocalItem,
  enqueue,
  localItemId,
  type AddPreview,
} from '@/lib/shopping/offline-queue';
import { shouldQueue } from '@/lib/shopping/offline-sync';
import { queueStore } from '@/lib/shopping/queue-store';
import {
  refreshListAfterChange,
  restoreItem,
  retryShoppingChange,
  shoppingListRefetchInterval,
} from '@/lib/shopping/query-sync';
import type { CreateListItemInput } from '@/lib/validators/shopping.validator';
import { flushShoppingQueue } from '@/hooks/useOfflineQueue';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';

/**
 * The household's list, refreshed every 15 s while the page is open and
 * paused while a shopping change is on its way (`shoppingListRefetchInterval`).
 * `useIsMutating` re-renders this hook when that count changes, which is
 * what lifts the pause again.
 */
export function useShoppingList(initialData?: ShoppingListItemJson[]) {
  const changesInFlight = useIsMutating({ mutationKey: shoppingKeys.all });
  return useQuery({
    queryKey: shoppingKeys.list(),
    queryFn: fetchShoppingList,
    initialData,
    refetchInterval: shoppingListRefetchInterval(changesInFlight),
  });
}

export function useProductCategories(initialData?: ProductCategoryJson[]) {
  return useQuery({
    queryKey: shoppingKeys.categories(),
    queryFn: fetchCategories,
    initialData,
    staleTime: 5 * 60 * 1000,
  });
}

/** Kind names starting with `q`; nothing is asked while `q` is blank. */
export function useKindSuggestions(q: string) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: shoppingKeys.kinds(trimmed.toLowerCase()),
    queryFn: () => fetchKindSuggestions(trimmed),
    enabled: trimmed.length > 0,
    staleTime: 30 * 1000,
  });
}

/** Whether the browser says there is a connection (true on the server). */
export const isOnline = () =>
  typeof navigator === 'undefined' ? true : navigator.onLine;

const newChangeId = () => crypto.randomUUID();

/**
 * Whether a change must wait in the queue: no signal, or earlier changes
 * still waiting (a change sent now could overtake them).
 */
export const mustQueue = (userId: string) =>
  !isOnline() || queueStore.snapshot(userId).changes.length > 0;

/**
 * Adds an item; without signal (offline, or no answer) the add waits in the
 * queue and shows on the list at once (`applyQueueToList`). The form always
 * sends a `clientId`, so a send after a lost answer is recognised.
 */
export function useAddListItem(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'add'],
    networkMode: 'always',
    retry: retryShoppingChange,
    mutationFn: async ({
      preview,
      ...data
    }: CreateListItemInput & {
      clientId: string;
      /** How the list shows the item while the add waits. */
      preview: AddPreview;
    }): Promise<ShoppingListItemJson | null> => {
      const queue = () => {
        queueStore.update(userId, (state) =>
          enqueue(state, {
            id: newChangeId(),
            at: new Date().toISOString(),
            type: 'add',
            input: data,
            preview,
          })
        );
        return null;
      };
      if (mustQueue(userId)) return queue();
      try {
        return await addListItem(data);
      } catch (error) {
        if (shouldQueue(error, isOnline())) return queue();
        throw error;
      }
    },
    onSuccess: (item) => {
      if (!item) {
        // Queued: shown from the queue until it is sent. With signal it
        // waited only behind earlier changes: send them all now.
        if (isOnline()) void flushShoppingQueue(queryClient, userId);
        return;
      }
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) =>
          list && !list.some((existing) => existing.id === item.id)
            ? [...list, item]
            : list
      );
      // A new kind may have been created: refresh the suggestions; and a new
      // product (a typed brand): refresh the kind's "Which one" choices.
      void queryClient.invalidateQueries({ queryKey: shoppingKeys.allKinds() });
      void queryClient.invalidateQueries({
        queryKey: shoppingKeys.products(item.kind.id),
      });
    },
    onSettled: () => refreshListAfterChange(queryClient),
    onError: (error) => toast.error(error.message),
  });
}

/**
 * Ticks or unticks one item, showing the change at once and undoing it if the
 * server refuses (for instance 409 once a trip took the item). Requests for
 * the same item run one after another (`scope`), so a quick tick and untick
 * reach the server in the order they were tapped.
 */
export function useSetItemChecked(userId: string, itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'tick', itemId],
    retry: retryShoppingChange,
    scope: { id: `shopping-item-${itemId}` },
    networkMode: 'always',
    // Without signal, or for an item added offline (not on the server yet),
    // the tick waits in the queue; the optimistic tick stays.
    mutationFn: async ({ id, checked }: { id: string; checked: boolean }) => {
      const queue = () => {
        queueStore.update(userId, (state) =>
          enqueue(state, {
            id: newChangeId(),
            at: new Date().toISOString(),
            type: 'tick',
            itemId: id,
            checked,
          })
        );
        return null;
      };
      if (mustQueue(userId) || id.startsWith(localItemId(''))) return queue();
      try {
        return await setItemChecked(id, checked);
      } catch (error) {
        if (shouldQueue(error, isOnline())) return queue();
        throw error;
      }
    },
    onMutate: async ({ id, checked }) => {
      await queryClient.cancelQueries({ queryKey: shoppingKeys.list() });
      const previous = queryClient.getQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list()
      );
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) =>
          list?.map((item) =>
            item.id === id
              ? {
                  ...item,
                  checkedAt: checked ? new Date().toISOString() : null,
                  checkedById: checked ? userId : null,
                  checkedBy: checked ? item.checkedBy : null,
                }
              : item
          )
      );
      return { previous };
    },
    onError: (error, { id }, context) => {
      if (context?.previous) {
        const previous = context.previous;
        queryClient.setQueryData<ShoppingListItemJson[]>(
          shoppingKeys.list(),
          (list) => restoreItem(list, previous, id, { reinsert: false })
        );
      }
      // 404: deleted meanwhile (perhaps by this phone); nothing to tell.
      if (error instanceof ShoppingRequestError && error.status === 404) return;
      toast.error(error.message);
    },
    onSuccess: (result) => {
      // Queued while online (behind earlier changes): send them all now.
      if (result === null && isOnline()) {
        void flushShoppingQueue(queryClient, userId);
      }
    },
    onSettled: () => refreshListAfterChange(queryClient),
  });
}

/** What an "Undo" after a delete sends to add the item back. */
const readdInput = (item: ShoppingListItemJson): CreateListItemInput => ({
  kindId: item.kind.id,
  ...(item.product ? { productId: item.product.id } : {}),
  ...(item.quantity !== null && item.unit !== null
    ? { quantity: item.quantity, unit: item.unit }
    : {}),
  ...(item.note ? { note: item.note } : {}),
});

/**
 * Removes an item at once, putting it back if the server refuses; the toast
 * offers "Undo", which adds it again (a mis-tap on a phone is easy).
 */
export function useDeleteListItem(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'delete'],
    // Not paused offline: cancelling an item added offline needs no
    // network, and a server delete then fails at once and is put back.
    networkMode: 'always',
    retry: retryShoppingChange,
    // An item that exists only on this phone is cancelled in the queue.
    mutationFn: async (item: ShoppingListItemJson) => {
      if (item.clientId && item.id === localItemId(item.clientId)) {
        const clientId = item.clientId;
        queueStore.update(userId, (state) => dropLocalItem(state, clientId));
        return;
      }
      await deleteListItem(item.id);
    },
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: shoppingKeys.list() });
      const previous = queryClient.getQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list()
      );
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) => list?.filter((item) => item.id !== id)
      );
      return { previous };
    },
    onSuccess: (_result, item) => {
      if (item.clientId && item.id === localItemId(item.clientId)) {
        toast(`Removed ${item.kind.name}`);
        return;
      }
      toast(`Removed ${item.kind.name}`, {
        action: {
          label: 'Undo',
          // Comes back as a new item: added by whoever pressed Undo, at the
          // end of its section, and ticked again only if it was your tick.
          onClick: () =>
            addListItem(readdInput(item))
              .then((readded) =>
                item.checkedAt !== null && item.checkedById === userId
                  ? setItemChecked(readded.id, true)
                  : undefined
              )
              .catch((error: Error) => toast.error(error.message))
              // Refresh whatever got through, even when the re-tick failed.
              .finally(
                () =>
                  void queryClient.invalidateQueries({
                    queryKey: shoppingKeys.list(),
                  })
              ),
        },
      });
    },
    onError: (error, item, context) => {
      if (context?.previous) {
        const previous = context.previous;
        queryClient.setQueryData<ShoppingListItemJson[]>(
          shoppingKeys.list(),
          (list) => restoreItem(list, previous, item.id)
        );
      }
      toast.error(error.message);
    },
    onSettled: () => refreshListAfterChange(queryClient),
  });
}
