import { accountsKeys } from '@/hooks/useAccounts';
import { transactionsKeys } from '@/hooks/useTransactions';
import { countSavedChanges } from '@/lib/change-count';
import { WRITE_TIMEOUT_MS } from '@/lib/shopping/client';
import {
  discardFailedEntry,
  EMPTY_ENTRY_QUEUE,
  retryFailedEntry,
  type EntryQueue,
} from '@/lib/transactions/entry-queue';
import { entryQueueStore } from '@/lib/transactions/entry-queue-store';
import { flushEntries, isEntryFlushing } from '@/lib/transactions/entry-sync';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getSession } from 'next-auth/react';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

/**
 * Whether the browser's session now is `userId` (a fresh session read).
 * Asked inside the cross-tab lock, so it gets the writes' time limit: a
 * stalled read counts as "not now" and the next run asks again.
 */
async function sessionIs(userId: string): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), WRITE_TIMEOUT_MS);
  });
  try {
    const session = await Promise.race([getSession(), limit]);
    return session?.user?.id === userId;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends the user's waiting entries (money entry queue spec) and, when any
 * was sent or given up, fetches balances and lists again. Each sent entry
 * counts as a saved change, so `RefreshOnChange` pages render again;
 * failures show in the banner (`EntryQueueSync`), not as toasts.
 */
export async function flushEntryQueue(
  queryClient: QueryClient,
  userId: string
) {
  // A call that joins a run already going leaves counting to its starter.
  const starter = !isEntryFlushing(userId);
  const result = await flushEntries(
    {
      load: () => entryQueueStore.read(userId),
      save: (next) => {
        entryQueueStore.update(userId, () => next);
      },
    },
    { isOwner: () => sessionIs(userId), key: userId }
  );
  if (starter) countSavedChanges(result.sent);
  if (result.sent > 0 || result.refused.length > 0) {
    void queryClient.invalidateQueries({ queryKey: accountsKeys.all });
    void queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
  }
  return result;
}

/** How often waiting entries are tried again while the app is open. */
const RETRY_MS = 30_000;

/** The user's entry queue, with `discard` and `retry` for a failed entry. */
export function useEntryQueue(userId: string) {
  const queryClient = useQueryClient();
  const queue: EntryQueue = useSyncExternalStore(
    entryQueueStore.subscribe,
    () => entryQueueStore.snapshot(userId),
    () => EMPTY_ENTRY_QUEUE
  );
  const flush = useCallback(
    () => flushEntryQueue(queryClient, userId),
    [queryClient, userId]
  );
  const discard = useCallback(
    (clientId: string) =>
      entryQueueStore.update(userId, (q) => discardFailedEntry(q, clientId)),
    [userId]
  );
  const retry = useCallback(
    (clientId: string) => {
      entryQueueStore.update(userId, (q) =>
        retryFailedEntry(q, clientId, new Date().toISOString())
      );
      void flush();
    },
    [userId, flush]
  );
  return { queue, flush, discard, retry };
}

/**
 * Sends waiting entries from any signed-in page: on mount, when the
 * browser comes back online, on returning to the app, and every 30 s while
 * any wait. Mount once.
 */
export function useEntryQueueSender(userId: string) {
  const { queue, flush } = useEntryQueue(userId);

  useEffect(() => {
    void flush();
    const onOnline = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flush();
    };
    const onStorage = () => entryQueueStore.reload();
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('storage', onStorage);
    };
  }, [flush]);

  const waiting = queue.entries.length;
  useEffect(() => {
    if (waiting === 0) return;
    const timer = window.setInterval(() => void flush(), RETRY_MS);
    return () => window.clearInterval(timer);
  }, [waiting, flush]);
}
