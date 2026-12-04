import {
  EMPTY_QUEUE,
  enqueue,
  queueKey,
  type QueuedChange,
} from '@/lib/shopping/offline-queue';
import { shouldQueue } from '@/lib/shopping/offline-sync';
import { ShoppingRequestError } from '@/lib/shopping/client';
import { createQueueStore } from '@/lib/shopping/queue-store';
import { describe, expect, it, vi } from 'vitest';

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};
const change: QueuedChange = {
  id: 'q1',
  at: 'a',
  type: 'tick',
  itemId: 'item-1',
  checked: true,
};

describe('createQueueStore', () => {
  it('reads, updates, saves and notifies', () => {
    const storage = memoryStorage();
    const store = createQueueStore(() => storage);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    expect(store.snapshot('u1')).toBe(EMPTY_QUEUE);
    store.update('u1', (state) => enqueue(state, change));

    expect(store.snapshot('u1').changes).toEqual([change]);
    expect(JSON.parse(storage.data.get(queueKey('u1'))!).changes).toEqual([
      change,
    ]);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
  });

  it('keeps the same snapshot object until something changes (for useSyncExternalStore)', () => {
    const store = createQueueStore(() => memoryStorage());
    expect(store.snapshot('u1')).toBe(store.snapshot('u1'));
  });

  it('re-reads storage when another tab wrote it', () => {
    const storage = memoryStorage();
    const store = createQueueStore(() => storage);
    store.snapshot('u1');

    storage.setItem(
      queueKey('u1'),
      JSON.stringify(enqueue(EMPTY_QUEUE, change))
    );
    store.reload();

    expect(store.snapshot('u1').changes).toEqual([change]);
  });

  it('works with no storage at all (server render)', () => {
    const store = createQueueStore(() => null);
    store.update('u1', (state) => enqueue(state, change));
    expect(store.snapshot('u1').changes).toEqual([change]);
  });
});

describe('shouldQueue', () => {
  it('queues when offline or when the request got no answer', () => {
    expect(shouldQueue(new Error('anything'), false)).toBe(true);
    expect(shouldQueue(new TypeError('Failed to fetch'), true)).toBe(true);
  });

  it('does not queue a refusal or a server error while online', () => {
    expect(
      shouldQueue(new ShoppingRequestError('Already bought', 409), true)
    ).toBe(false);
    expect(
      shouldQueue(new ShoppingRequestError('Bad gateway', 502), true)
    ).toBe(false);
  });
});
