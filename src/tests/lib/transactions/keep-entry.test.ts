import { describe, expect, it, vi } from 'vitest';

import {
  EMPTY_ENTRY_QUEUE,
  enqueueEntry,
  type EntryQueue,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';
import { isEntryQueued, keepEntry } from '@/lib/transactions/keep-entry';

const entry: QueuedEntry = {
  input: {
    amount: 7,
    type: 'EXPENSE',
    date: '2026-12-10T10:00:00.000Z',
    accountId: 'acc',
    clientId: 'c1',
  },
  at: 'now',
  preview: { accountName: 'Cash', currency: 'PLN' },
};

function store(accepts = true) {
  let queue: EntryQueue = EMPTY_ENTRY_QUEUE;
  return {
    update: vi.fn((_user: string, change: (q: EntryQueue) => EntryQueue) => {
      if (!accepts) return false;
      queue = change(queue);
      return true;
    }),
    get queue() {
      return queue;
    },
  };
}

describe('keepEntry', () => {
  it("queues the entry under the user's key", () => {
    const s = store();
    expect(keepEntry(s, 'u1', entry.input, entry.preview, 'now')).toBe(true);
    expect(s.update).toHaveBeenCalledWith('u1', expect.any(Function));
    expect(s.queue.entries).toEqual([entry]);
  });

  it('keeps nothing without a user id', () => {
    const s = store();
    expect(keepEntry(s, undefined, entry.input, entry.preview, 'now')).toBe(
      false
    );
    expect(s.update).not.toHaveBeenCalled();
  });

  it('answers false when storage refuses', () => {
    expect(
      keepEntry(store(false), 'u1', entry.input, entry.preview, 'now')
    ).toBe(false);
  });
});

describe('isEntryQueued', () => {
  it('finds an entry by its clientId', () => {
    const queue = enqueueEntry(EMPTY_ENTRY_QUEUE, entry);
    expect(isEntryQueued(queue, 'c1')).toBe(true);
    expect(isEntryQueued(queue, 'c2')).toBe(false);
  });
});
