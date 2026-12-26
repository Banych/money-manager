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
import { readdItem, type Readd } from '@/lib/shopping/readd';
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
 * Sends an add, or leaves it in the queue (`null`) without signal: offline,
 * no answer, or earlier changes still waiting. Its `clientId` lets the
 * server recognise a send after a lost answer.
 */
async function sendAdd(
  userId: string,
  input: CreateListItemInput & { clientId: string },
  preview: AddPreview
): Promise<ShoppingListItemJson | null> {
  const queue = () => {
    queueStore.update(userId, (state) =>
      enqueue(state, {
        id: newChangeId(),
        at: new Date().toISOString(),
        type: 'add',
        input,
        preview,
      })
    );
    return null;
  };
  if (mustQueue(userId)) return queue();
  try {
    return await addListItem(input);
  } catch (error) {
    if (shouldQueue(error, isOnline())) return queue();
    throw error;
  }
}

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
    mutationFn: ({
      preview,
      ...data
    }: CreateListItemInput & {
      clientId: string;
      /** How the list shows the item while the add waits. */
      preview: AddPreview;
    }) => sendAdd(userId, data, preview),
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

/** Sends one tick per row, or queues it (`sendLineTicks`). */
const sendTicks = (userId: string, ids: string[], checked: boolean) =>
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
  });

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
      sendTicks(userId, ids, checked),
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

/**
 * Adds a deleted item back (the delete toast's "Undo") as the form's add
 * does: without signal it waits in the queue and shows at once. Your own
 * tick follows the add, sent or queued on its own.
 */
function useReaddListItem(userId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'readd'],
    meta: { onlyQueued: onlyQueued.readd },
    networkMode: 'always',
    retry: retryShoppingChange,
    mutationFn: async ({ input, preview, ticked }: Readd) => {
      const item = await sendAdd(userId, input, preview);
      const id = item?.id ?? localItemId(input.clientId);
      const tick = ticked ? await sendTicks(userId, [id], true) : null;
      return { item, tick };
    },
    onSuccess: ({ item, tick }) => {
      if (item) {
        const tickSent = tick?.queued.length === 0 && tick.refused.length === 0;
        const shown = tickSent
          ? {
              ...item,
              checkedAt: new Date().toISOString(),
              checkedById: userId,
            }
          : item;
        queryClient.setQueryData<ShoppingListItemJson[]>(
          shoppingKeys.list(),
          (list) =>
            list && !list.some((existing) => existing.id === item.id)
              ? [...list, shown]
              : list
        );
      }
      // The item is back, only not ticked.
      if (tick?.refused[0]) toast.error(tick.refused[0].error.message);
      // Queued while online (behind earlier changes): send them all now.
      if ((!item || tick?.queued.length) && isOnline()) {
        void flushShoppingQueue(queryClient, userId);
      }
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => refreshListAfterChange(queryClient),
  });
}

/**
 * Removes an item at once, putting it back if the server refuses; the toast
 * offers "Undo", which adds it again (a mis-tap on a phone is easy).
 */
export function useDeleteListItem(userId: string) {
  const queryClient = useQueryClient();
  const { mutate: readd } = useReaddListItem(userId);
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
      const back = readdItem(item, userId, newChangeId());
      // The closing toast still takes a second tap.
      let undone = false;
      toast(`Removed ${item.kind.name}`, {
        action: {
          label: 'Undo',
          // Comes back as a new item: added by whoever pressed Undo, at the
          // end of its section, and ticked again only if it was your tick.
          onClick: () => {
            if (undone) return;
            undone = true;
            readd(back);
          },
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
