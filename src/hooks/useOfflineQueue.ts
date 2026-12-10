import { accountsKeys } from '@/hooks/useAccounts';
import { transactionsKeys } from '@/hooks/useTransactions';
import { countSavedChanges } from '@/lib/change-count';
import { shoppingKeys } from '@/lib/shopping/client';
import {
  discardFailed,
  EMPTY_QUEUE,
  type QueueState,
} from '@/lib/shopping/offline-queue';
import { flushQueue, isFlushing } from '@/lib/shopping/offline-sync';
import { queueStore } from '@/lib/shopping/queue-store';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { toast } from 'sonner';

/**
 * Sends the user's queue and, when anything was sent or refused, fetches
 * the shopping data and balances again; shows each refusal once. Each sent
 * change counts as a saved change (`countSavedChanges()`), as a mutation
 * does, so Home and the other `RefreshOnChange` pages render again.
 */
export async function flushShoppingQueue(
  queryClient: QueryClient,
  userId: string
) {
  // A call that joins a run already going leaves the toasts to its starter.
  const starter = !isFlushing();
  // A sign-out clears the queue (`clearAll()`): a send in flight then
  // saves nothing, so the cleared queue is not written back.
  const generation = queueStore.generation();
  // Sent so far, for a run that throws partway (a storage write failing):
  // those changes were saved on the server and still count.
  let sentSoFar = 0;
  let result: Awaited<ReturnType<typeof flushQueue>>;
  try {
    result = await flushQueue(
      {
        load: () => queueStore.read(userId),
        save: (next) => queueStore.update(userId, () => next),
        stopped: () => queueStore.generation() !== generation,
      },
      undefined,
      (_change, outcome) => {
        if (outcome.kind === 'sent') sentSoFar += 1;
        // Each answered change leaves the queue's overlay: show the
        // server's list at once instead of after the whole run.
        void queryClient.invalidateQueries({ queryKey: shoppingKeys.list() });
      }
    );
  } catch (error) {
    // Only the starter's callback runs, so a joined call counts nothing.
    countSavedChanges(sentSoFar);
    throw error;
  }
  if (starter) {
    for (const message of new Set(result.refused)) {
      toast.error(`A change made without signal was not saved: ${message}`);
    }
  }
  // Counted by the starter only: a joined call gets the same result.
  if (starter) countSavedChanges(result.sent);
  if (result.sent > 0 || result.refused.length > 0) {
    void queryClient.invalidateQueries({ queryKey: shoppingKeys.all });
    void queryClient.invalidateQueries({ queryKey: accountsKeys.all });
    void queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
  }
  return result;
}

/** How often a waiting queue is tried again while the page is open. */
const RETRY_MS = 30_000;

/**
 * The user's offline queue (shopping spec, "Working without signal"): its
 * state, a `flush` that sends it, and `discard` for a failed finish. Sending
 * on its own schedule is `useOfflineQueueSender`, mounted once for the whole
 * app.
 */
export function useOfflineQueue(userId: string) {
  const queryClient = useQueryClient();
  const state: QueueState = useSyncExternalStore(
    queueStore.subscribe,
    () => queueStore.snapshot(userId),
    () => EMPTY_QUEUE
  );
  const flush = useCallback(
    () => flushShoppingQueue(queryClient, userId),
    [queryClient, userId]
  );
  const discard = useCallback(
    (id: string) => queueStore.update(userId, (s) => discardFailed(s, id)),
    [userId]
  );
  return { state, flush, discard };
}

/**
 * Sends the queue on every signed-in page (the installed app opens on the
 * dashboard, not the list): on mount, when the browser comes back online,
 * on returning to the app, and every 30 s while something waits. Mount once.
 */
export function useOfflineQueueSender(userId: string) {
  const { state, flush } = useOfflineQueue(userId);

  useEffect(() => {
    void flush();
    const onOnline = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flush();
    };
    const onStorage = () => queueStore.reload();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, [flush]);

  const waiting = state.changes.length;
  useEffect(() => {
    if (waiting === 0) return;
    const timer = window.setInterval(() => void flush(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [waiting, flush]);
}
