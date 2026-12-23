import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_ENTRY_QUEUE,
  enqueueEntry,
  entryQueueKey,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';
import {
  createEntryQueueStore,
  ENTRY_GENERATION_KEY,
} from '@/lib/transactions/entry-queue-store';
import { flushEntries, type EntrySend } from '@/lib/transactions/entry-sync';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => void map.set(k, v)),
    removeItem: (k: string) => void map.delete(k),
    key: (i: number) => [...map.keys()][i] ?? null,
    get length() {
      return map.size;
    },
  };
}

const entry: QueuedEntry = {
  input: {
    amount: 3,
    type: 'INCOME',
    date: '2026-12-10T10:00:00.000Z',
    accountId: 'acc',
    clientId: 'c1',
  },
  at: 'a',
  preview: { accountName: 'Bank', currency: 'EUR' },
};

describe('createEntryQueueStore', () => {
  it('saves an update and tells subscribers', () => {
    const storage = memoryStorage();
    const store = createEntryQueueStore(() => storage);
    const listener = vi.fn();
    store.subscribe(listener);
    expect(store.update('u1', (q) => enqueueEntry(q, entry))).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.map.get(entryQueueKey('u1'))!).entries).toEqual([
      entry,
    ]);
    expect(store.snapshot('u1').entries).toEqual([entry]);
  });

  it('answers false when storage refuses, keeping nothing', () => {
    const storage = memoryStorage();
    storage.setItem.mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const store = createEntryQueueStore(() => storage);
    expect(store.update('u1', (q) => enqueueEntry(q, entry))).toBe(false);
    expect(store.read('u1')).toEqual(EMPTY_ENTRY_QUEUE);
    expect(store.snapshot('u1')).toEqual(EMPTY_ENTRY_QUEUE);
  });

  it('answers false without storage', () => {
    const store = createEntryQueueStore(() => null);
    expect(store.update('u1', (q) => enqueueEntry(q, entry))).toBe(false);
  });

  it('keeps the same snapshot until something changes', () => {
    const store = createEntryQueueStore(() => memoryStorage());
    const first = store.snapshot('u1');
    expect(store.snapshot('u1')).toBe(first);
    store.update('u1', (q) => enqueueEntry(q, entry));
    expect(store.snapshot('u1')).not.toBe(first);
  });

  it('reads storage afresh after it was cleared behind its back', () => {
    const storage = memoryStorage();
    const store = createEntryQueueStore(() => storage);
    store.update('u1', (q) => enqueueEntry(q, entry));
    const listener = vi.fn();
    store.subscribe(listener);
    storage.map.clear(); // a sign-out's clearEntryQueues
    expect(store.read('u1')).toEqual(EMPTY_ENTRY_QUEUE);
    expect(store.snapshot('u1')).toEqual(EMPTY_ENTRY_QUEUE);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("counts every user's entries, and clears them with the cached copies", () => {
    const storage = memoryStorage();
    const store = createEntryQueueStore(() => storage);
    store.update('u1', (q) => enqueueEntry(q, entry));
    store.update('u2', (q) => enqueueEntry(q, entry));
    expect(store.waiting()).toBe(2);
    store.clearAll();
    expect(store.waiting()).toBe(0);
    expect([...storage.map.keys()]).toEqual([ENTRY_GENERATION_KEY]);
    expect(store.snapshot('u1')).toEqual(EMPTY_ENTRY_QUEUE);
  });

  it("changes the generation in every tab's store on a clear, and only then", () => {
    const storage = memoryStorage();
    const tabA = createEntryQueueStore(() => storage);
    const tabB = createEntryQueueStore(() => storage);
    const before = tabA.generation();
    tabA.update('u1', (q) => enqueueEntry(q, entry));
    expect(tabA.generation()).toBe(before);
    tabB.clearAll();
    expect(tabA.generation()).not.toBe(before);
  });

  // Marked only after the clear, another tab could find the queue empty under
  // the old generation and write its entry back.
  it('changes the generation before it removes any queue', () => {
    const storage = memoryStorage();
    const tabA = createEntryQueueStore(() => storage);
    const tabB = createEntryQueueStore(() => storage);
    tabA.update('u1', (q) => enqueueEntry(q, entry));
    const before = tabA.generation();
    const atRemoval: string[] = [];
    const remove = storage.removeItem;
    storage.removeItem = (k) => {
      atRemoval.push(tabA.generation());
      remove(k);
    };
    tabB.clearAll();
    expect(atRemoval).toHaveLength(1);
    expect(atRemoval[0]).not.toBe(before);
  });

  it('writes the marker after the clear, when a full storage has room again', () => {
    const storage = memoryStorage();
    const store = createEntryQueueStore(() => storage);
    store.update('u1', (q) => enqueueEntry(q, entry));
    storage.setItem.mockImplementation((k: string, v: string) => {
      if (storage.map.size > 0) throw new Error('QuotaExceededError');
      storage.map.set(k, v);
    });
    store.clearAll();
    expect(storage.map.has(ENTRY_GENERATION_KEY)).toBe(true);
  });

  it('counts nothing and still changes generation without storage', () => {
    const store = createEntryQueueStore(() => null);
    const before = store.generation();
    expect(store.waiting()).toBe(0);
    store.clearAll();
    expect(store.generation()).not.toBe(before);
  });

  it.each<EntrySend>(['sent', { server: 'Boom' }, { refused: 'Gone' }])(
    'writes nothing back when a clear lands during a send answered %j',
    async (answer) => {
      const storage = memoryStorage();
      const store = createEntryQueueStore(() => storage);
      store.update('u1', (q) => enqueueEntry(q, entry));
      await flushEntries(
        {
          load: () => store.read('u1'),
          save: (next) => void store.update('u1', () => next),
        },
        {
          isOwner: async () => true,
          lock: (run) => run(),
          send: async () => {
            store.clearAll();
            return answer;
          },
        }
      );
      expect([...storage.map.keys()]).toEqual([ENTRY_GENERATION_KEY]);
    }
  );

  it('forgets cached copies on reload', () => {
    const storage = memoryStorage();
    const store = createEntryQueueStore(() => storage);
    store.snapshot('u1');
    storage.map.set(
      entryQueueKey('u1'),
      JSON.stringify({ entries: [entry], failed: [] })
    );
    store.reload();
    expect(store.snapshot('u1').entries).toEqual([entry]);
  });
});
