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
  refreshListAfterChange,
  restoreItem,
  retryShoppingChange,
  shoppingListRefetchInterval,
} from '@/lib/shopping/query-sync';
import type { CreateListItemInput } from '@/lib/validators/shopping.validator';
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

export function useAddListItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'add'],
    retry: retryShoppingChange,
    mutationFn: (data: CreateListItemInput) => addListItem(data),
    onSuccess: (item) => {
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) =>
          list && !list.some((existing) => existing.id === item.id)
            ? [...list, item]
            : list
      );
      // A new kind may have been created: refresh the suggestions.
      void queryClient.invalidateQueries({ queryKey: shoppingKeys.allKinds() });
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
    mutationFn: ({ id, checked }: { id: string; checked: boolean }) =>
      setItemChecked(id, checked),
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
    retry: retryShoppingChange,
    mutationFn: (item: ShoppingListItemJson) => deleteListItem(item.id),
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
