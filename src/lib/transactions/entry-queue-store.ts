import { createGeneration } from '@/lib/queue-generation';
import {
  clearEntryQueues,
  EMPTY_ENTRY_QUEUE,
  loadEntryQueue,
  saveEntryQueue,
  waitingEntries,
  type EntryQueue,
} from '@/lib/transactions/entry-queue';

type EntryStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'removeItem' | 'length' | 'key'
>;

/** Written on every clear; outside the queues' prefix, so a clear leaves it. */
export const ENTRY_GENERATION_KEY = 'money-manager:entry-queue-generation';

const isEmpty = (queue: EntryQueue) =>
  queue.entries.length === 0 && queue.failed.length === 0;

/**
 * The entry queue as an external store for `useSyncExternalStore`.
 * Storage is the truth: `read()` (for a send) and `update()` start from
 * it, so another tab's entries and a sign-out's clear are seen. There is no
 * memory-only queue: an `update()` storage refuses answers false and the
 * form keeps the entry (money entry queue spec, decision 3).
 * `snapshot()` is the cached copy React renders from.
 */
export function createEntryQueueStore(getStorage: () => EntryStorage | null) {
  const listeners = new Set<() => void>();
  const cache = new Map<string, EntryQueue>();
  const generation = createGeneration(getStorage, ENTRY_GENERATION_KEY);
  const notify = () => listeners.forEach((listener) => listener());

  const fromStorage = (userId: string): EntryQueue => {
    const queue = loadEntryQueue(getStorage(), userId);
    return isEmpty(queue) ? EMPTY_ENTRY_QUEUE : queue;
  };

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    snapshot(userId: string): EntryQueue {
      let queue = cache.get(userId);
      if (!queue) {
        queue = fromStorage(userId);
        cache.set(userId, queue);
      }
      return queue;
    },
    /** The queue as stored now, refreshing the cached copy. */
    read(userId: string): EntryQueue {
      const queue = fromStorage(userId);
      const cached = cache.get(userId);
      if (!cached || JSON.stringify(cached) !== JSON.stringify(queue)) {
        cache.set(userId, queue);
        notify();
      }
      return queue;
    },
    /** Applies `change` to the stored queue; false when storage refused it. */
    update(userId: string, change: (queue: EntryQueue) => EntryQueue): boolean {
      const next = change(fromStorage(userId));
      if (!saveEntryQueue(getStorage(), userId, next)) return false;
      cache.set(userId, isEmpty(next) ? EMPTY_ENTRY_QUEUE : next);
      notify();
      return true;
    },
    /** Entries waiting or failed over every user's queue (the sign-out confirm). */
    waiting: (): number => waitingEntries(getStorage()),
    /**
     * Drops every user's queue (sign-out) and starts a new generation, so an
     * entry the form sent before it is not kept after it (`keepEntry()`).
     * The marker changes before the clear, so no other tab finds the queue
     * empty under the old one, and after it, when a full storage that
     * refused the first write has room again.
     */
    clearAll() {
      generation.bump();
      clearEntryQueues(getStorage());
      generation.bump();
      cache.clear();
      notify();
    },
    /** Changes on each `clearAll()`, in any tab. */
    generation: generation.current,
    /** Forgets the cached copies (another tab wrote the queue) and notifies. */
    reload() {
      cache.clear();
      notify();
    },
  };
}

const browserStorage = (): EntryStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The app's entry queue, over `localStorage` in the browser. */
export const entryQueueStore = createEntryQueueStore(browserStorage);
