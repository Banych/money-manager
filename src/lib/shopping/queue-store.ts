import {
  EMPTY_QUEUE,
  loadQueue,
  saveQueue,
  type QueueState,
} from '@/lib/shopping/offline-queue';

type QueueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * The offline queue as an external store for `useSyncExternalStore`: one
 * cached snapshot per user (the same object until it changes), updates that
 * save to storage and notify, and `reload()` for another tab's writes.
 */
export function createQueueStore(getStorage: () => QueueStorage | null) {
  const listeners = new Set<() => void>();
  const cache = new Map<string, QueueState>();

  const notify = () => listeners.forEach((listener) => listener());

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot(userId: string): QueueState {
      let state = cache.get(userId);
      if (!state) {
        state = loadQueue(getStorage(), userId);
        // An empty queue is always the one shared object.
        if (state.changes.length === 0 && state.failed.length === 0) {
          state = EMPTY_QUEUE;
        }
        cache.set(userId, state);
      }
      return state;
    },
    update(userId: string, change: (state: QueueState) => QueueState) {
      // From the cache when there is one: a storage that refuses writes
      // (private mode, full) must not lose the earlier changes.
      const next = change(cache.get(userId) ?? loadQueue(getStorage(), userId));
      cache.set(userId, next);
      saveQueue(getStorage(), userId, next);
      notify();
    },
    /** Forget the cache (another tab wrote the queue) and notify. */
    reload() {
      cache.clear();
      notify();
    },
  };
}

const browserStorage = (): QueueStorage | null => {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
};

/** The app's queue store, over `localStorage` in the browser. */
export const queueStore = createQueueStore(browserStorage);
