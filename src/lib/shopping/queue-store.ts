import {
  EMPTY_QUEUE,
  loadQueue,
  saveQueue,
  type QueueState,
} from '@/lib/shopping/offline-queue';

type QueueStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Nothing waiting, failed or remembered (sent ids stay for late ticks). */
const isEmpty = (state: QueueState) =>
  state.changes.length === 0 &&
  state.failed.length === 0 &&
  Object.keys(state.resolved).length === 0;

/**
 * The offline queue as an external store for `useSyncExternalStore`.
 *
 * Storage is the truth while it accepts writes: `read()` (used by a send)
 * and `update()` start from it, so another tab's changes are neither lost
 * nor sent twice. A storage that refuses writes (private mode, full) leaves
 * the queue in memory for this visit. `snapshot()` is the cached copy React
 * renders from: the same object until it changes.
 */
export function createQueueStore(getStorage: () => QueueStorage | null) {
  const listeners = new Set<() => void>();
  const cache = new Map<string, QueueState>();
  // Users whose last save was refused: memory is the truth for them.
  const unsaved = new Set<string>();

  const notify = () => listeners.forEach((listener) => listener());

  const fromStorage = (userId: string): QueueState => {
    const state = loadQueue(getStorage(), userId);
    return isEmpty(state) ? EMPTY_QUEUE : state;
  };

  /** The current queue: storage when it works, else memory. */
  const current = (userId: string): QueueState =>
    unsaved.has(userId)
      ? (cache.get(userId) ?? EMPTY_QUEUE)
      : fromStorage(userId);

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot(userId: string): QueueState {
      let state = cache.get(userId);
      if (!state) {
        state = current(userId);
        cache.set(userId, state);
      }
      return state;
    },
    /** The queue as stored now (for a send), refreshing the cached copy. */
    read(userId: string): QueueState {
      const state = current(userId);
      const cached = cache.get(userId);
      if (!cached || JSON.stringify(cached) !== JSON.stringify(state)) {
        cache.set(userId, state);
        notify();
      }
      return state;
    },
    update(userId: string, change: (state: QueueState) => QueueState) {
      const next = change(current(userId));
      cache.set(userId, next);
      if (saveQueue(getStorage(), userId, next)) unsaved.delete(userId);
      else unsaved.add(userId);
      notify();
    },
    /**
     * Forget the cached copies (another tab wrote the queue) and notify;
     * a queue held only in memory (storage refused it) is kept.
     */
    reload() {
      for (const userId of [...cache.keys()]) {
        if (!unsaved.has(userId)) cache.delete(userId);
      }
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
