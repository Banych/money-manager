import { shoppingKeys } from '@/lib/shopping/client';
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
