import {
  EMPTY_QUEUE,
  enqueue,
  localItemId,
  queueKey,
  resolveItemId,
  settleChange,
  type QueuedChange,
} from '@/lib/shopping/offline-queue';
import { shouldQueue } from '@/lib/shopping/offline-sync';
import { ShoppingRequestError } from '@/lib/shopping/client';
import { createQueueStore, GENERATION_KEY } from '@/lib/shopping/queue-store';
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

  it('reads storage itself for a send, not a stale copy', () => {
    const storage = memoryStorage();
    const store = createQueueStore(() => storage);
    store.snapshot('u1');
    storage.setItem(
      queueKey('u1'),
      JSON.stringify(enqueue(EMPTY_QUEUE, change))
    );

    expect(store.read('u1').changes).toEqual([change]);
  });

  it("updates from storage, so another tab's changes are kept", () => {
    const storage = memoryStorage();
    const store = createQueueStore(() => storage);
    store.snapshot('u1');
    storage.setItem(
      queueKey('u1'),
      JSON.stringify(enqueue(EMPTY_QUEUE, change))
    );

    store.update('u1', (state) => enqueue(state, { ...change, id: 'q2' }));

    expect(store.snapshot('u1').changes.map((c) => c.id)).toEqual(['q1', 'q2']);
  });

  it('keeps changes in memory when storage refuses to save', () => {
    const data = new Map<string, string>();
    const refusing = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: () => {
        throw new Error('full');
      },
    };
    const store = createQueueStore(() => refusing);

    store.update('u1', (state) => enqueue(state, change));
    store.update('u1', (state) => enqueue(state, { ...change, id: 'q2' }));

    expect(store.read('u1').changes.map((c) => c.id)).toEqual(['q1', 'q2']);
  });

  it('keeps an in-memory queue through a reload (another tab wrote storage)', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    };
    const store = createQueueStore(() => refusing);
    store.update('u1', (state) => enqueue(state, change));

    store.reload();

    expect(store.snapshot('u1').changes).toEqual([change]);
  });

  it('clears every queue, in storage and in memory, and starts a new generation (sign-out)', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    };
    data.set('other-app', 'kept');
    const store = createQueueStore(() => storage);
    store.update('u1', (state) => enqueue(state, change));
    store.update('u2', (state) => enqueue(state, { ...change, id: 'q2' }));
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.generation();

    store.clearAll();

    expect([...data.keys()].filter((k) => k !== GENERATION_KEY)).toEqual([
      'other-app',
    ]);
    expect(store.snapshot('u1')).toBe(EMPTY_QUEUE);
    expect(store.generation()).not.toBe(before);
    expect(listener).toHaveBeenCalled();
  });

  // Whole-branch review: a send in another tab did not see this tab's clear,
  // read the emptied queue as "add cancelled" and deleted the item.
  it("changes another tab's generation too (the marker in storage)", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    };
    const tabA = createQueueStore(() => storage);
    const tabB = createQueueStore(() => storage);
    const before = tabA.generation();

    tabB.clearAll();

    expect(tabA.generation()).not.toBe(before);
  });

  it('drops a queue held only in memory on clearAll', () => {
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    };
    const store = createQueueStore(() => refusing);
    store.update('u1', (state) => enqueue(state, change));

    store.clearAll();

    expect(store.read('u1')).toBe(EMPTY_QUEUE);
  });

  // Parking lot, 2026-12-07: the sign-out confirm read storage only.
  it('counts waiting changes in storage and those held only in memory', () => {
    const data = new Map<string, string>();
    let refuse = false;
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (refuse) throw new Error('full');
        data.set(k, v);
      },
      removeItem: (k: string) => void data.delete(k),
      key: (i: number) => [...data.keys()][i] ?? null,
      get length() {
        return data.size;
      },
    };
    const store = createQueueStore(() => storage);
    store.update('u1', (state) => enqueue(state, change));
    refuse = true;
    // u2's queue stays in memory; u1's next save is refused too, so
    // memory (two changes) is its truth, not the stored one.
    store.update('u2', (state) => enqueue(state, { ...change, id: 'q2' }));
    store.update('u1', (state) => enqueue(state, { ...change, id: 'q3' }));

    expect(store.waiting()).toBe(3);
  });

  it("keeps a sent add's id through the store once the queue is otherwise empty", () => {
    const storage = memoryStorage();
    const store = createQueueStore(() => storage);
    const add: QueuedChange = {
      id: 'a1',
      at: 'x',
      type: 'add',
      input: { clientId: 'c1', kindName: 'Bread' },
      preview: { kindName: 'Bread' },
    };
    store.update('u1', (state) => enqueue(state, add));
    store.update('u1', (state) =>
      settleChange(state, 'a1', { kind: 'sent', itemId: 'srv-1' })
    );

    expect(resolveItemId(store.read('u1'), localItemId('c1'))).toBe('srv-1');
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
