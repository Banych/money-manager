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
} from '@/lib/shopping/client';
import type { CreateListItemInput } from '@/lib/validators/shopping.validator';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

/**
 * How often an open list asks for the partner's changes. React Query skips
 * the poll while the tab is hidden; returning to the app refetches anyway
 * (`refetchOnWindowFocus: 'always'`, `src/lib/query-client.ts`).
 */
export const SHOPPING_LIST_REFRESH_MS = 15_000;

/**
 * The household's list, refreshed while the page is open. The refresh pauses
 * while a shopping change is on its way, so a poll that started before the
 * server applied it cannot briefly undo what the screen already shows.
 */
export function useShoppingList(initialData?: ShoppingListItemJson[]) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: shoppingKeys.list(),
    queryFn: fetchShoppingList,
    initialData,
    refetchInterval: () =>
      queryClient.isMutating({ mutationKey: shoppingKeys.all }) > 0
        ? false
        : SHOPPING_LIST_REFRESH_MS,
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
    mutationFn: (data: CreateListItemInput) => addListItem(data),
    onSuccess: (item) => {
      queryClient.setQueryData<ShoppingListItemJson[]>(
        shoppingKeys.list(),
        (list) =>
          list && !list.some((existing) => existing.id === item.id)
            ? [...list, item]
            : list
      );
      // A new kind may have been created; the list's order comes from the server.
      queryClient.invalidateQueries({ queryKey: shoppingKeys.all });
    },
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
    onError: (error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(shoppingKeys.list(), context.previous);
      }
      toast.error(error.message);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: shoppingKeys.list() }),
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
export function useDeleteListItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: [...shoppingKeys.all, 'delete'],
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
          onClick: () =>
            addListItem(readdInput(item))
              .then(() =>
                queryClient.invalidateQueries({ queryKey: shoppingKeys.list() })
              )
              .catch((error: Error) => toast.error(error.message)),
        },
      });
    },
    onError: (error, _item, context) => {
      if (context?.previous) {
        queryClient.setQueryData(shoppingKeys.list(), context.previous);
      }
      toast.error(error.message);
    },
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: shoppingKeys.list() }),
  });
}
