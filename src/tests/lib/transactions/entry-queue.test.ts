import { describe, expect, it } from 'vitest';

import {
  clearEntryQueues,
  countEntryServerError,
  discardFailedEntry,
  EMPTY_ENTRY_QUEUE,
  enqueueEntry,
  entryQueueKey,
  loadEntryQueue,
  retryFailedEntry,
  saveEntryQueue,
  settleEntry,
  waitingEntries,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i: number) => [...map.keys()][i] ?? null,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

const entry = (
  clientId: string,
  extra: Partial<QueuedEntry> = {}
): QueuedEntry => ({
  input: {
    amount: 12.5,
    type: 'EXPENSE',
    date: '2026-12-10T10:00:00.000Z',
    accountId: 'acc',
    clientId,
  },
  at: '2026-12-10T10:00:01.000Z',
  preview: { accountName: 'Cash', currency: 'PLN' },
  ...extra,
});

describe('loadEntryQueue and saveEntryQueue', () => {
  it('round-trips a queue', () => {
    const storage = memoryStorage();
    const q = enqueueEntry(EMPTY_ENTRY_QUEUE, entry('c1'));
    expect(saveEntryQueue(storage, 'u1', q)).toBe(true);
    expect(loadEntryQueue(storage, 'u1')).toEqual(q);
  });

  it('reads anything unreadable as empty', () => {
    expect(loadEntryQueue(null, 'u1')).toEqual(EMPTY_ENTRY_QUEUE);
    const corrupt = memoryStorage({ [entryQueueKey('u1')]: '{nope' });
    expect(loadEntryQueue(corrupt, 'u1')).toEqual(EMPTY_ENTRY_QUEUE);
    const shape = memoryStorage({ [entryQueueKey('u1')]: '[1,2]' });
    expect(loadEntryQueue(shape, 'u1')).toEqual(EMPTY_ENTRY_QUEUE);
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadEntryQueue(throwing, 'u1')).toEqual(EMPTY_ENTRY_QUEUE);
  });

  it('drops an unreadable entry and keeps a good one beside it', () => {
    const good = entry('c1');
    const bad = [
      { ...good, input: { ...good.input, clientId: undefined } },
      { ...good, input: { ...good.input, amount: '12' } },
      { ...good, input: { ...good.input, accountId: 3 } },
      { ...good, input: { ...good.input, type: 'TRANSFER' } },
      { ...good, input: { ...good.input, date: undefined } },
      { ...good, preview: undefined },
    ];
    const storage = memoryStorage({
      [entryQueueKey('u1')]: JSON.stringify({
        entries: [...bad, good],
        failed: [{ nope: true }],
      }),
    });
    expect(loadEntryQueue(storage, 'u1')).toEqual({
      entries: [good],
      failed: [],
    });
  });

  it('removes the key instead of saving an empty queue', () => {
    const storage = memoryStorage({ [entryQueueKey('u1')]: 'old' });
    expect(saveEntryQueue(storage, 'u1', EMPTY_ENTRY_QUEUE)).toBe(true);
    expect(storage.map.has(entryQueueKey('u1'))).toBe(false);
  });

  it('answers false when storage refuses the write', () => {
    const refusing = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => {},
    };
    expect(
      saveEntryQueue(
        refusing,
        'u1',
        enqueueEntry(EMPTY_ENTRY_QUEUE, entry('c1'))
      )
    ).toBe(false);
    expect(saveEntryQueue(null, 'u1', EMPTY_ENTRY_QUEUE)).toBe(false);
  });
});

describe('queue changes', () => {
  const two = enqueueEntry(
    enqueueEntry(EMPTY_ENTRY_QUEUE, entry('c1')),
    entry('c2')
  );

  it('does not queue the same clientId twice', () => {
    expect(enqueueEntry(two, entry('c1'))).toBe(two);
  });

  it('removes a sent entry', () => {
    expect(settleEntry(two, 'c1', { kind: 'sent' }).entries).toEqual([
      entry('c2'),
    ]);
  });

  it('moves a refused entry to failed with its message', () => {
    const next = settleEntry(two, 'c2', {
      kind: 'refused',
      message: 'Account not found',
      maybeSaved: false,
    });
    expect(next.entries).toEqual([entry('c1')]);
    expect(next.failed).toEqual([
      {
        input: entry('c2').input,
        at: entry('c2').at,
        preview: entry('c2').preview,
        message: 'Account not found',
        maybeSaved: false,
      },
    ]);
  });

  it('leaves the queue alone for an entry no longer in it', () => {
    expect(settleEntry(EMPTY_ENTRY_QUEUE, 'c1', { kind: 'sent' })).toBe(
      EMPTY_ENTRY_QUEUE
    );
    expect(
      settleEntry(EMPTY_ENTRY_QUEUE, 'c1', {
        kind: 'refused',
        message: 'x',
        maybeSaved: true,
      })
    ).toBe(EMPTY_ENTRY_QUEUE);
  });

  it('counts a server error on its entry only', () => {
    const next = countEntryServerError(countEntryServerError(two, 'c1'), 'c1');
    expect(next.entries[0].serverErrors).toBe(2);
    expect(next.entries[1].serverErrors).toBeUndefined();
  });

  it('discards a failed entry and puts one back for another try', () => {
    const failed = settleEntry(two, 'c1', {
      kind: 'refused',
      message: 'Server error',
      maybeSaved: true,
    });
    expect(discardFailedEntry(failed, 'c1').failed).toEqual([]);
    const retried = retryFailedEntry(
      countEntryServerError(failed, 'c2'),
      'c1',
      'later'
    );
    expect(retried.failed).toEqual([]);
    expect(retried.entries.map((e) => e.input.clientId)).toEqual(['c2', 'c1']);
    const back = retried.entries[1];
    expect(back.input).toEqual(entry('c1').input);
    expect(back.serverErrors).toBeUndefined();
    expect(back.at).toBe('later');
  });
});

describe('waitingEntries and clearEntryQueues', () => {
  const shoppingKey = 'money-manager:shopping-queue:u1';

  function twoUsers() {
    const storage = memoryStorage({ [shoppingKey]: '{"changes":[]}' });
    saveEntryQueue(
      storage,
      'u1',
      enqueueEntry(enqueueEntry(EMPTY_ENTRY_QUEUE, entry('a')), entry('b'))
    );
    saveEntryQueue(
      storage,
      'u2',
      settleEntry(enqueueEntry(EMPTY_ENTRY_QUEUE, entry('c')), 'c', {
        kind: 'refused',
        message: 'x',
        maybeSaved: false,
      })
    );
    return storage;
  }

  it("counts waiting and failed entries over every user's queue", () => {
    expect(waitingEntries(twoUsers())).toBe(3);
    expect(waitingEntries(null)).toBe(0);
  });

  it("clears every user's entries and leaves other keys", () => {
    const storage = twoUsers();
    clearEntryQueues(storage);
    expect([...storage.map.keys()]).toEqual([shoppingKey]);
  });
});
