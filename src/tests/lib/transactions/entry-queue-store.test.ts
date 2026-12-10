import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_ENTRY_QUEUE,
  enqueueEntry,
  entryQueueKey,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';
import { createEntryQueueStore } from '@/lib/transactions/entry-queue-store';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: vi.fn((k: string, v: string) => void map.set(k, v)),
    removeItem: (k: string) => void map.delete(k),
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
