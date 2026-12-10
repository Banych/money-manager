import {
  clearQueues,
  EMPTY_QUEUE,
  loadQueue,
  saveQueue,
  waitingChanges,
  type QueueState,
} from '@/lib/shopping/offline-queue';

type ListableStorage = Pick<
  Storage,
  'getItem' | 'setItem' | 'length' | 'key' | 'removeItem'
>;
/** Listing and removing keys is needed only to count and clear every user. */
type QueueStorage = Pick<Storage, 'getItem' | 'setItem'> &
  Partial<Pick<Storage, 'length' | 'key' | 'removeItem'>>;

/**
 * Written on every clear; outside the queues' prefix, so `clearQueues()`
 * leaves it.
 */
export const GENERATION_KEY = 'money-manager:shopping-queue-generation';

const listable = (storage: QueueStorage | null): ListableStorage | null =>
  storage &&
  typeof storage.key === 'function' &&
  typeof storage.removeItem === 'function'
    ? (storage as ListableStorage)
    : null;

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
  // Bumped by `clearAll()`: a send that started before it saves nothing.
  // Kept in storage too, so a send in another tab sees the clear.
  let generation = 0;
  const storedGeneration = (): string | null => {
    try {
      return getStorage()?.getItem(GENERATION_KEY) ?? null;
    } catch {
      return null;
    }
  };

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
     * Changes waiting or failed over every user's queue: storage, and memory
     * for a user whose queue storage refused (the sign-out confirm).
     */
    waiting(): number {
      let count = waitingChanges(listable(getStorage()), (userId) =>
        unsaved.has(userId)
      );
      for (const userId of unsaved) {
        const state = cache.get(userId);
        if (state) count += state.changes.length + state.failed.length;
      }
      return count;
    },
    /**
     * Drops every user's queue, in storage and in memory (sign-out), and
     * starts a new generation, in this tab and in storage for the others:
     * a send already in flight checks it (`generation()`) and saves
     * nothing more.
     */
    clearAll() {
      generation += 1;
      try {
        getStorage()?.setItem(
          GENERATION_KEY,
          `${Date.now()}-${Math.random().toString(36).slice(2)}`
        );
      } catch {
        // Refused: this tab's own count still changes.
      }
      clearQueues(listable(getStorage()));
      cache.clear();
      unsaved.clear();
      notify();
    },
    /**
     * Changes on each `clearAll()` in any tab (the stored marker) or in this
     * one; a run compares it with its start.
     */
    generation: (): string => `${generation}:${storedGeneration() ?? ''}`,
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
