import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ postEntry: vi.fn() }));
vi.mock('@/lib/transactions/entry-client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/transactions/entry-client')>()),
  postEntry: m.postEntry,
}));

import {
  EntryNoAnswerError,
  EntryRequestError,
} from '@/lib/transactions/entry-client';
import {
  EMPTY_ENTRY_QUEUE,
  enqueueEntry,
  type EntryQueue,
  type QueuedEntry,
} from '@/lib/transactions/entry-queue';
import {
  flushEntries,
  MAX_ENTRY_SERVER_ERRORS,
  sendEntry,
  type EntrySend,
} from '@/lib/transactions/entry-sync';

const entry = (clientId: string): QueuedEntry => ({
  input: {
    amount: 5,
    type: 'EXPENSE',
    date: '2026-12-10T10:00:00.000Z',
    accountId: 'acc',
    clientId,
  },
  at: 'a',
  preview: { accountName: 'Cash', currency: 'PLN' },
});

const noLock = <T>(run: () => Promise<T>) => run();

function store(initial: EntryQueue) {
  let state = initial;
  return {
    load: vi.fn(() => state),
    save: vi.fn((next: EntryQueue) => {
      state = next;
    }),
    get state() {
      return state;
    },
    set state(next: EntryQueue) {
      state = next;
    },
  };
}

const queueOf = (...ids: string[]) =>
  ids.reduce((q, id) => enqueueEntry(q, entry(id)), EMPTY_ENTRY_QUEUE);

beforeEach(() => {
  m.postEntry.mockReset();
});

describe('sendEntry', () => {
  it('reads each answer', async () => {
    m.postEntry.mockResolvedValueOnce({ id: 't' });
    await expect(sendEntry(entry('c'))).resolves.toBe('sent');
    m.postEntry.mockRejectedValueOnce(new EntryNoAnswerError());
    await expect(sendEntry(entry('c'))).resolves.toBe('network');
    m.postEntry.mockRejectedValueOnce(
      new EntryRequestError('Unauthorized', 401)
    );
    await expect(sendEntry(entry('c'))).resolves.toBe('network');
    m.postEntry.mockRejectedValueOnce(new EntryRequestError('Boom', 500));
    await expect(sendEntry(entry('c'))).resolves.toEqual({ server: 'Boom' });
    m.postEntry.mockRejectedValueOnce(new EntryRequestError('Gone', 404));
    await expect(sendEntry(entry('c'))).resolves.toEqual({ refused: 'Gone' });
  });

  it('reads an unexpected error as no answer, so the run stops cleanly', async () => {
    m.postEntry.mockRejectedValueOnce(new Error('weird'));
    await expect(sendEntry(entry('c'))).resolves.toBe('network');
  });

  it('sends the entry with its clientId', async () => {
    m.postEntry.mockResolvedValueOnce({ id: 't' });
    await sendEntry(entry('c9'));
    expect(m.postEntry).toHaveBeenCalledWith(entry('c9').input);
  });
});

describe('flushEntries', () => {
  const owner = async () => true;

  it('sends every waiting entry in order', async () => {
    const s = store(queueOf('c1', 'c2'));
    const sent: string[] = [];
    const send = vi.fn(async (e: QueuedEntry): Promise<EntrySend> => {
      sent.push(e.input.clientId);
      return 'sent';
    });
    await expect(
      flushEntries(s, { isOwner: owner, lock: noLock, send })
    ).resolves.toEqual({ sent: 2, refused: [] });
    expect(sent).toEqual(['c1', 'c2']);
    expect(s.state).toEqual(EMPTY_ENTRY_QUEUE);
  });

  it('stops at the first entry that gets no answer', async () => {
    const s = store(queueOf('c1', 'c2'));
    const send = vi.fn(async (): Promise<EntrySend> => 'network');
    await expect(
      flushEntries(s, { isOwner: owner, lock: noLock, send })
    ).resolves.toEqual({ sent: 0, refused: [] });
    expect(send).toHaveBeenCalledTimes(1);
    expect(s.state).toEqual(queueOf('c1', 'c2'));
  });

  it('counts a server error and still sends the next entry', async () => {
    const s = store(queueOf('c1', 'c2'));
    const send = vi.fn(
      async (e: QueuedEntry): Promise<EntrySend> =>
        e.input.clientId === 'c1' ? { server: 'Boom' } : 'sent'
    );
    await expect(
      flushEntries(s, { isOwner: owner, lock: noLock, send })
    ).resolves.toEqual({ sent: 1, refused: [] });
    expect(s.state.entries).toEqual([{ ...entry('c1'), serverErrors: 1 }]);
  });

  it('gives an entry up on its fifth server error, as maybe saved', async () => {
    const s = store({
      entries: [{ ...entry('c1'), serverErrors: MAX_ENTRY_SERVER_ERRORS - 1 }],
      failed: [],
    });
    const send = vi.fn(async (): Promise<EntrySend> => ({ server: 'Boom' }));
    await expect(
      flushEntries(s, { isOwner: owner, lock: noLock, send })
    ).resolves.toEqual({ sent: 0, refused: ['Boom'] });
    expect(s.state.entries).toEqual([]);
    expect(s.state.failed).toMatchObject([
      { message: 'Boom', maybeSaved: true },
    ]);
  });

  it('moves a refused entry to failed, as not saved', async () => {
    const s = store(queueOf('c1'));
    const send = vi.fn(async (): Promise<EntrySend> => ({ refused: 'Gone' }));
    await flushEntries(s, { isOwner: owner, lock: noLock, send });
    expect(s.state.failed).toMatchObject([
      { message: 'Gone', maybeSaved: false },
    ]);
  });

  it("sends nothing when the browser's session is not the queue's owner", async () => {
    const s = store(queueOf('c1'));
    const send = vi.fn(async (): Promise<EntrySend> => 'sent');
    await expect(
      flushEntries(s, { isOwner: async () => false, lock: noLock, send })
    ).resolves.toEqual({ sent: 0, refused: [] });
    expect(send).not.toHaveBeenCalled();
    expect(s.state).toEqual(queueOf('c1'));
  });

  it('asks for the owner only when something waits', async () => {
    const isOwner = vi.fn(owner);
    await flushEntries(store(EMPTY_ENTRY_QUEUE), {
      isOwner,
      lock: noLock,
      send: vi.fn(),
    });
    expect(isOwner).not.toHaveBeenCalled();
  });

  it('writes nothing back for an entry cleared during its send', async () => {
    const s = store(queueOf('c1'));
    const send = vi.fn(async (): Promise<EntrySend> => {
      s.state = EMPTY_ENTRY_QUEUE; // a sign-out cleared the queue
      return { server: 'Boom' };
    });
    await flushEntries(s, { isOwner: owner, lock: noLock, send });
    expect(s.state).toEqual(EMPTY_ENTRY_QUEUE);
  });

  it('shares a run that is already going', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const s = store(queueOf('c1'));
    const send = vi.fn(async (): Promise<EntrySend> => {
      await gate;
      return 'sent';
    });
    const first = flushEntries(s, { isOwner: owner, lock: noLock, send });
    const second = flushEntries(s, { isOwner: owner, lock: noLock, send });
    expect(second).toBe(first);
    release();
    await first;
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("does not join another user's run", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const send = vi.fn(async (): Promise<EntrySend> => {
      await gate;
      return 'sent';
    });
    const first = flushEntries(store(queueOf('a1')), {
      isOwner: owner,
      lock: noLock,
      send,
      key: 'userA',
    });
    const second = flushEntries(store(queueOf('b1')), {
      isOwner: owner,
      lock: noLock,
      send,
      key: 'userB',
    });
    expect(second).not.toBe(first);
    release();
    await Promise.all([first, second]);
    expect(send).toHaveBeenCalledTimes(2);
  });
});
