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

function store(accepts = true, generation = '0:') {
  let queue: EntryQueue = EMPTY_ENTRY_QUEUE;
  return {
    generation: () => generation,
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
    expect(keepEntry(s, 'u1', entry.input, entry.preview, 'now', '0:')).toBe(
      'kept'
    );
    expect(s.update).toHaveBeenCalledWith('u1', expect.any(Function));
    expect(s.queue.entries).toEqual([entry]);
  });

  it('keeps nothing without a user id', () => {
    const s = store();
    expect(
      keepEntry(s, undefined, entry.input, entry.preview, 'now', '0:')
    ).toBe('refused');
    expect(s.update).not.toHaveBeenCalled();
  });

  it('says so when storage refuses', () => {
    expect(
      keepEntry(store(false), 'u1', entry.input, entry.preview, 'now', '0:')
    ).toBe('refused');
  });

  // Parking lot, 2026-12-10: a send that failed after a sign-out's clear
  // wrote its entry into the emptied queue.
  it('keeps nothing when the queue was cleared since the submit', () => {
    const s = store(true, '1:x');
    expect(keepEntry(s, 'u1', entry.input, entry.preview, 'now', '0:')).toBe(
      'signed-out'
    );
    expect(s.update).not.toHaveBeenCalled();
  });

  it('names the sign-out, not storage, once the session is gone too', () => {
    const s = store(true, '1:x');
    expect(
      keepEntry(s, undefined, entry.input, entry.preview, 'now', '0:')
    ).toBe('signed-out');
  });
});

describe('isEntryQueued', () => {
  it('finds an entry by its clientId', () => {
    const queue = enqueueEntry(EMPTY_ENTRY_QUEUE, entry);
    expect(isEntryQueued(queue, 'c1')).toBe(true);
    expect(isEntryQueued(queue, 'c2')).toBe(false);
  });
});
