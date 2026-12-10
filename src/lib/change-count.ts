/**
 * Saved changes since the app loaded, counted for `RefreshOnChange` on
 * every page: a successful React Query mutation (`ChangeCounter` in the
 * root layout) and every change the offline queue sent
 * (`flushShoppingQueue()`), which goes out as a plain `fetch`. A page
 * keeps the count it last showed (`pageIsStale()`), so one that
 * `router.back()` restores after a change saved elsewhere renders again;
 * a page on screen renders again through `onSavedChange()`.
 */
let changes = 0;

/**
 * A mutation's `meta.onlyQueued`: whether its answer means the change only
 * waits in the offline queue. Nothing is saved yet, and the queue's send
 * counts it (`flushShoppingQueue()`), so counting the mutation's success
 * too would count it twice.
 */
export type OnlyQueued = (data: unknown, variables: unknown) => boolean;
const listeners = new Set<() => void>();

/** How many changes were saved since the app loaded. */
export const savedChangeCount = (): number => changes;

/** Counts `count` saved changes (none for 0) and tells every listener once. */
export function countSavedChanges(count = 1): void {
  if (count <= 0) return;
  changes += count;
  for (const listener of [...listeners]) listener();
}

/** Calls `listener` after each counted change; returns the unsubscribe. */
export function onSavedChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
