import { ShoppingRequestError, shoppingKeys } from '@/lib/shopping/client';
import type { QueryClient } from '@tanstack/react-query';

/**
 * How often an open list asks for the partner's changes. React Query skips
 * the poll while the tab is hidden; returning to the app refetches anyway
 * (`refetchOnWindowFocus: 'always'`, `src/lib/query-client.ts`).
 */
export const SHOPPING_LIST_REFRESH_MS = 15_000;

/**
 * The list's poll interval given how many shopping changes are on their way:
 * paused while one is, so a poll that started before the server applied it
 * cannot briefly undo what the screen already shows. The caller must
 * re-render when that count changes (`useIsMutating`), or a pause computed
 * during a change is never lifted.
 */
export function shoppingListRefetchInterval(changesInFlight: number) {
  return changesInFlight > 0 ? false : SHOPPING_LIST_REFRESH_MS;
}

/**
 * A shopping change's `onSettled`: refetch the list once the last change in
 * flight settles, so one change's refetch cannot overwrite another's
 * optimistic update. It does not return the refetch: React Query waits for
 * `onSettled` before it counts the change as finished, and a change that
 * waits for its refetch would still count as in flight when that refetch
 * lands.
 */
export function refreshListAfterChange(queryClient: QueryClient): void {
  // The settling change itself still counts here.
  if (queryClient.isMutating({ mutationKey: shoppingKeys.all }) <= 1) {
    void queryClient.invalidateQueries({ queryKey: shoppingKeys.list() });
  }
}

/**
 * A shopping change's `retry`: once more after a network failure or a server
 * error, never after a refusal (a 4xx answers the same the second time, and
 * the user would wait a second longer for its message).
 */
export function retryShoppingChange(
  failureCount: number,
  error: Error
): boolean {
  if (error instanceof ShoppingRequestError && error.status < 500) return false;
  return failureCount < 1;
}

/**
 * The list with one item put back as it was before a failed change, leaving
 * every other optimistic change in place (restoring the whole earlier list
 * would undo a second change still on its way). A missing item is re-inserted
 * only when `reinsert` is true (a failed delete).
 */
export function restoreItem<T extends { id: string }>(
  current: T[] | undefined,
  previous: T[],
  id: string,
  { reinsert = true }: { reinsert?: boolean } = {}
): T[] | undefined {
  if (!current) return current;
  const index = previous.findIndex((item) => item.id === id);
  if (index === -1) return current;
  const before = previous[index];
  if (current.some((item) => item.id === id)) {
    return current.map((item) => (item.id === id ? before : item));
  }
  // Gone from the list: a failed delete puts it back after the item that
  // preceded it; a failed tick does not (a delete removed it meanwhile).
  if (!reinsert) return current;
  const anchor = previous[index - 1];
  const at = anchor
    ? current.findIndex((item) => item.id === anchor.id) + 1
    : 0;
  return [...current.slice(0, at), before, ...current.slice(at)];
}
