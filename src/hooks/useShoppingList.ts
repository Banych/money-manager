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
  onlyQueued,
  type AddPreview,
} from '@/lib/shopping/offline-queue';
import {
  deleteFailedMessage,
  deleteLineRows,
  sendLineTicks,
  sendRowDelete,
} from '@/lib/shopping/line-actions';
import type { ShoppingListLine } from '@/lib/shopping/list-view';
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
    meta: { onlyQueued: onlyQueued.add },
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

/** React Query's first retry delay, kept for a line's per-row retry. */
const LINE_RETRY_DELAY_MS = 1000;

const retryPause = () =>
  new Promise<void>((resolve) => setTimeout(resolve, LINE_RETRY_DELAY_MS));

/**
 * Ticks or unticks a whole line, one request per row (`sendLineTicks`),
 * showing the change at once. A row the server refuses (409 once a trip took
 * it) goes back as it was; rows that wait in the queue stay ticked. Every
 * tick of one kind's rows runs in tap order (`scope` per kind name), even
 * when a row moves between lines.
 */
export function useSetLineChecked(userId: string, kindName: string) {
  const queryClient = useQueryClient();
  const kindKey = kindName.toLowerCase();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'tick', kindKey],
    meta: { onlyQueued: onlyQueued.lineTick },
    retry: retryShoppingChange,
    scope: { id: `shopping-kind-${kindKey}` },
    networkMode: 'always',
    mutationFn: ({ ids, checked }: { ids: string[]; checked: boolean }) =>
      sendLineTicks(ids, checked, {
        send: setItemChecked,
        queue: (itemId, value) =>
          queueStore.update(userId, (state) =>
            enqueue(state, {
              id: newChangeId(),
              at: new Date().toISOString(),
              type: 'tick',
              itemId,
              checked: value,
            })
          ),
        mustQueue: () => mustQueue(userId),
        shouldQueue: (error) => shouldQueue(error, isOnline()),
        isLocal: (itemId) => itemId.startsWith(localItemId('')),
        // Per row: the mutation's own retry never sees a row's error.
        retry: retryShoppingChange,
        wait: retryPause,
      }),
    onMutate: async ({ ids, checked }) => {
      await queryClient.cancelQueries({ queryKey: shoppingKeys.list() });
      const previous = queryClient.getQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list()
      );
      const changing = new Set(ids);
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) =>
          list?.map((item) =>
            changing.has(item.id)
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
    onSuccess: ({ queued, refused }, _variables, context) => {
      if (context?.previous && refused.length > 0) {
        const previous = context.previous;
        queryClient.setQueryData<ShoppingListItemJson[]>(
          shoppingKeys.list(),
          (list) =>
            refused.reduce(
              (current, { id }) =>
                restoreItem(current, previous, id, { reinsert: false }),
              list
            )
        );
      }
      // 404: deleted meanwhile (perhaps by this phone); nothing to tell.
      const shown = refused.find(
        ({ error }) =>
          !(error instanceof ShoppingRequestError && error.status === 404)
      );
      if (shown) toast.error(shown.error.message);
      // Queued while online (behind earlier changes): send them all now.
      if (queued.length > 0 && isOnline()) {
        void flushShoppingQueue(queryClient, userId);
      }
    },
    onError: (error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(shoppingKeys.list(), context.previous);
      }
      toast.error(error.message);
    },
    onSettled: () => refreshListAfterChange(queryClient),
  });
}

/**
 * Deletes every row of a line after the screen's confirm (`deleteLineRows`),
 * removing them at once and putting back any the server refuses. No Undo:
 * the confirm asked first.
 */
export function useDeleteListLine(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'delete-line'],
    networkMode: 'always',
    retry: retryShoppingChange,
    mutationFn: (line: ShoppingListLine) =>
      deleteLineRows(line.items, {
        remove: (id) =>
          sendRowDelete(id, {
            remove: deleteListItem,
            isOnline,
            retry: () => false,
            wait: retryPause,
          }),
        dropLocal: (clientId) =>
          queueStore.update(userId, (state) => dropLocalItem(state, clientId)),
        isLocal: (item) =>
          item.clientId !== null && item.id === localItemId(item.clientId),
      }),
    onMutate: async (line) => {
      await queryClient.cancelQueries({ queryKey: shoppingKeys.list() });
      const previous = queryClient.getQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list()
      );
      const removing = new Set(line.items.map((item) => item.id));
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) => list?.filter((item) => !removing.has(item.id))
      );
      return { previous };
    },
    onSuccess: ({ refused }, line, context) => {
      if (refused.length === 0) {
        toast(`Removed ${line.kind.name}`);
        return;
      }
      if (context?.previous) {
        const previous = context.previous;
        queryClient.setQueryData<ShoppingListItemJson[]>(
          shoppingKeys.list(),
          (list) =>
            refused.reduce(
              (current, { id }) => restoreItem(current, previous, id),
              list
            )
        );
      }
      toast.error(
        deleteFailedMessage(
          refused[0].error,
          line.kind.name,
          refused.length < line.items.length
        )
      );
    },
    onError: (error, _line, context) => {
      if (context?.previous) {
        queryClient.setQueryData(shoppingKeys.list(), context.previous);
      }
      toast.error(error.message);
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
    // `sendRowDelete` tries again itself: it must know of every attempt.
    retry: false,
    // An item that exists only on this phone is cancelled in the queue.
    mutationFn: async (item: ShoppingListItemJson) => {
      if (item.clientId && item.id === localItemId(item.clientId)) {
        const clientId = item.clientId;
        queueStore.update(userId, (state) => dropLocalItem(state, clientId));
        return;
      }
      await sendRowDelete(item.id, {
        remove: deleteListItem,
        isOnline,
        retry: retryShoppingChange,
        wait: retryPause,
      });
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
      toast.error(deleteFailedMessage(error, item.kind.name));
    },
    onSettled: () => refreshListAfterChange(queryClient),
  });
}
