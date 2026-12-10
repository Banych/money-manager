import {
  EMPTY_ENTRY_QUEUE,
  loadEntryQueue,
  saveEntryQueue,
  type EntryQueue,
} from '@/lib/transactions/entry-queue';

type EntryStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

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
