import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  deleteListItem: vi.fn(),
  addListItem: vi.fn(),
  setItemChecked: vi.fn(),
  finishTripRequest: vi.fn(),
}));
vi.mock('@/lib/shopping/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/shopping/client')>()),
  addListItem: m.addListItem,
  deleteListItem: m.deleteListItem,
  setItemChecked: m.setItemChecked,
  finishTripRequest: m.finishTripRequest,
}));

import { ShoppingRequestError } from '@/lib/shopping/client';
import { createQueueStore } from '@/lib/shopping/queue-store';
import {
  EMPTY_QUEUE,
  enqueue,
  localItemId,
  type QueuedChange,
  type QueueState,
} from '@/lib/shopping/offline-queue';
import {
  classifySendError,
  flushQueue,
  isFlushing,
  sendChange,
} from '@/lib/shopping/offline-sync';

const add: QueuedChange = {
  id: 'q1',
  at: 'a',
  type: 'add',
  input: { clientId: 'c1', kindName: 'Bread' },
  preview: { kindName: 'Bread' },
};
const tick: QueuedChange = {
  id: 'q2',
  at: 'b',
  type: 'tick',
  itemId: localItemId('c1'),
  checked: true,
};
const finish: QueuedChange = {
  id: 'q3',
  at: 'c',
  type: 'finish',
  input: {
    clientId: 'f1',
    shopName: 'Lidl',
    payment: {
      mode: 'log',
      accountId: 'acc',
      amount: 5,
      date: '2026-12-04T10:00:00.000Z',
    },
  },
  shopName: 'Lidl',
};

beforeEach(() => {
  for (const f of Object.values(m)) f.mockReset();
});

describe('classifySendError', () => {
  it('keeps changes when the session is gone (401), to send after signing in', () => {
    expect(
      classifySendError(new ShoppingRequestError('Unauthorized', 401))
    ).toBe('network');
  });

  it('reads a failed fetch as network, a 5xx as server, a refusal as refused', () => {
    expect(classifySendError(new TypeError('Failed to fetch'))).toBe('network');
    expect(
      classifySendError(new ShoppingRequestError('Bad gateway', 502))
    ).toBe('server');
    expect(
      classifySendError(new ShoppingRequestError('Already bought', 409))
    ).toEqual({ refused: 'Already bought' });
  });
});

describe('sendChange', () => {
  it('sends an add and answers its server id', async () => {
    m.addListItem.mockResolvedValue({ id: 'item-9' });

    expect(await sendChange(add, EMPTY_QUEUE)).toEqual({
      kind: 'sent',
      itemId: 'item-9',
    });
    expect(m.addListItem).toHaveBeenCalledWith({
      clientId: 'c1',
      kindName: 'Bread',
    });
  });

  it('sends a tick with the resolved id, and waits while its add is unsent', async () => {
    const waiting: QueueState = { ...EMPTY_QUEUE, changes: [add, tick] };
    expect(await sendChange(tick, waiting)).toBe('network');
    expect(m.setItemChecked).not.toHaveBeenCalled();

    m.setItemChecked.mockResolvedValue({});
    const resolved: QueueState = { ...waiting, resolved: { c1: 'item-9' } };
    expect(await sendChange(tick, resolved)).toEqual({ kind: 'sent' });
    expect(m.setItemChecked).toHaveBeenCalledWith('item-9', true);
  });

  it('counts a tick on an item that is gone or bought as done, quietly', async () => {
    m.setItemChecked.mockRejectedValueOnce(
      new ShoppingRequestError('Item not found', 404)
    );
    m.setItemChecked.mockRejectedValueOnce(
      new ShoppingRequestError('Already bought', 409)
    );

    expect(
      await sendChange({ ...tick, itemId: 'item-3' }, EMPTY_QUEUE)
    ).toEqual({ kind: 'sent' });
    expect(
      await sendChange({ ...tick, itemId: 'item-3' }, EMPTY_QUEUE)
    ).toEqual({ kind: 'sent' });
  });

  it('still reports another refusal of a tick', async () => {
    m.setItemChecked.mockRejectedValue(
      new ShoppingRequestError('Invalid data provided', 400)
    );

    expect(
      await sendChange({ ...tick, itemId: 'item-3' }, EMPTY_QUEUE)
    ).toEqual({ kind: 'refused', message: 'Invalid data provided' });
  });

  it('drops a tick whose local id has no add left and no resolved id', async () => {
    expect(await sendChange(tick, EMPTY_QUEUE)).toEqual({ kind: 'sent' });
    expect(m.setItemChecked).not.toHaveBeenCalled();
  });

  it('sends a finish', async () => {
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });

    expect(await sendChange(finish, EMPTY_QUEUE)).toEqual({ kind: 'sent' });
    expect(m.finishTripRequest).toHaveBeenCalledWith(finish.input);
  });
});

describe('flushQueue', () => {
  const store = (initial: QueueState) => {
    let state = initial;
    return {
      load: () => state,
      save: (next: QueueState) => void (state = next),
      get: () => state,
    };
  };

  it('sends in order and resolves local ids on the way', async () => {
    const s = store(enqueue(enqueue(enqueue(EMPTY_QUEUE, add), tick), finish));
    m.addListItem.mockResolvedValue({ id: 'item-9' });
    m.setItemChecked.mockResolvedValue({});
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });

    const result = await flushQueue(s);

    expect(result).toEqual({ sent: 3, refused: [] });
    expect(s.get().changes).toEqual([]);
    expect(m.setItemChecked).toHaveBeenCalledWith('item-9', true);
    const order = [m.addListItem, m.setItemChecked, m.finishTripRequest].map(
      (f) => f.mock.invocationCallOrder[0]
    );
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('stops at a network failure and keeps that change and the rest', async () => {
    const s = store(enqueue(enqueue(EMPTY_QUEUE, add), tick));
    m.addListItem.mockRejectedValue(new TypeError('Failed to fetch'));

    const result = await flushQueue(s);

    expect(result).toEqual({ sent: 0, refused: [] });
    expect(s.get().changes.map((c) => c.id)).toEqual(['q1', 'q2']);
    expect(m.setItemChecked).not.toHaveBeenCalled();
  });

  it('drops a refused change and goes on', async () => {
    const s = store(enqueue(enqueue(EMPTY_QUEUE, add), finish));
    m.addListItem.mockRejectedValue(
      new ShoppingRequestError('Invalid data provided', 400)
    );
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });

    const result = await flushQueue(s);

    expect(result).toEqual({ sent: 1, refused: ['Invalid data provided'] });
    expect(s.get().changes).toEqual([]);
  });

  it('gives a change up after 5 server errors, so one bad change cannot block the queue', async () => {
    const s = store(enqueue(enqueue(EMPTY_QUEUE, add), finish));
    m.addListItem.mockRejectedValue(
      new ShoppingRequestError('Internal Server Error', 500)
    );
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });

    for (let i = 0; i < 4; i++) {
      expect((await flushQueue(s)).sent).toBe(0);
    }
    expect(s.get().changes[0]).toMatchObject({ id: 'q1', serverErrors: 4 });

    const fifth = await flushQueue(s);
    expect(fifth.refused).toEqual(['Internal Server Error']);
    expect(fifth.sent).toBe(1);
    expect(s.get().changes).toEqual([]);
  });

  it('deletes an item whose add was cancelled while it was being sent', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    m.addListItem.mockImplementation(async () => {
      // The user deletes the offline item while its add is on its way.
      s.save({ ...s.get(), changes: [] });
      return { id: 'item-9' };
    });
    m.deleteListItem.mockResolvedValue(undefined);

    await flushQueue(s);

    expect(m.deleteListItem).toHaveBeenCalledWith('item-9');
  });

  it('keeps a change queued while a cancelled add is being deleted', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    m.addListItem.mockImplementation(async () => {
      s.save({ ...s.get(), changes: [] });
      return { id: 'item-9' };
    });
    m.deleteListItem.mockImplementation(async () => {
      // The user ticks something while the delete is on its way.
      s.save(enqueue(s.get(), { ...tick, id: 'q-late', itemId: 'item-5' }));
    });
    m.setItemChecked.mockResolvedValue({});

    await flushQueue(s);

    expect(m.setItemChecked).toHaveBeenCalledWith('item-5', true);
    expect(s.get().changes).toEqual([]);
  });

  it('reports each settled change as it goes', async () => {
    const s = store(enqueue(enqueue(EMPTY_QUEUE, add), finish));
    m.addListItem.mockResolvedValue({ id: 'item-9' });
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });
    const settled = vi.fn();

    await flushQueue(s, undefined, settled);

    expect(settled.mock.calls.map((c) => c[0].id)).toEqual(['q1', 'q3']);
  });

  it('sends again after a run on an empty queue (no Web Locks: the run ends at once)', async () => {
    const s = store(EMPTY_QUEUE);
    expect(await flushQueue(s)).toEqual({ sent: 0, refused: [] });

    s.save(enqueue(s.get(), add));
    m.addListItem.mockResolvedValue({ id: 'item-9' });

    expect(await flushQueue(s)).toEqual({ sent: 1, refused: [] });
  });

  it('queues the delete again when deleting a cancelled add gets no answer', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    m.addListItem.mockImplementation(async () => {
      s.save({ ...s.get(), changes: [] });
      return { id: 'item-9' };
    });
    // No answer for the rest of this run (the queued delete is tried again
    // at once and gets none either).
    m.deleteListItem.mockRejectedValue(new TypeError('Failed to fetch'));

    await flushQueue(s);

    expect(s.get().changes).toMatchObject([
      { type: 'delete', itemId: 'item-9' },
    ]);

    m.deleteListItem.mockResolvedValue(undefined);
    await flushQueue(s);
    expect(m.deleteListItem).toHaveBeenLastCalledWith('item-9');
    expect(s.get().changes).toEqual([]);
  });

  // Parking lot, 2026-12-07: a sign-out clears the queue while a send is in
  // flight; the run must not write the cleared queue back.
  it('saves nothing more once stopped, so a cleared queue stays cleared', async () => {
    const s = store(enqueue(enqueue(EMPTY_QUEUE, add), finish));
    let cleared = false;
    m.addListItem.mockImplementation(async () => {
      cleared = true;
      s.save(EMPTY_QUEUE);
      return { id: 'item-9' };
    });
    const save = vi.spyOn(s, 'save');

    const result = await flushQueue({ ...s, save, stopped: () => cleared });

    expect(result).toEqual({ sent: 0, refused: [] });
    expect(save).toHaveBeenCalledTimes(1); // the clear itself
    expect(s.get()).toBe(EMPTY_QUEUE);
    expect(m.finishTripRequest).not.toHaveBeenCalled();
    // A cleared queue reads as "add cancelled meanwhile": no delete either.
    expect(m.deleteListItem).not.toHaveBeenCalled();
  });

  // Whole-branch review probe: tab B signs out while tab A sends an add.
  it('stops a run in one tab when another tab clears the queue', async () => {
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
    tabA.update('u1', (state) => enqueue(state, add));
    m.addListItem.mockImplementation(async () => {
      tabB.clearAll();
      return { id: 'item-9' };
    });
    m.deleteListItem.mockRejectedValue(new TypeError('Failed to fetch'));
    const start = tabA.generation();

    await flushQueue({
      load: () => tabA.read('u1'),
      save: (next) => tabA.update('u1', () => next),
      stopped: () => tabA.generation() !== start,
    });

    expect(m.deleteListItem).not.toHaveBeenCalled();
    expect(tabA.read('u1')).toBe(EMPTY_QUEUE);
  });

  it('sends nothing when stopped before it starts', async () => {
    const s = store(enqueue(EMPTY_QUEUE, finish));

    const result = await flushQueue({ ...s, stopped: () => true });

    expect(result).toEqual({ sent: 0, refused: [] });
    expect(m.finishTripRequest).not.toHaveBeenCalled();
    expect(s.get().changes).toHaveLength(1);
  });

  it('does not queue the delete of a cancelled add once stopped', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    let cleared = false;
    m.addListItem.mockImplementation(async () => {
      s.save(EMPTY_QUEUE); // cancelled meanwhile
      return { id: 'item-9' };
    });
    m.deleteListItem.mockImplementation(async () => {
      cleared = true;
      throw new TypeError('Failed to fetch');
    });

    await flushQueue({ ...s, stopped: () => cleared });

    expect(s.get()).toBe(EMPTY_QUEUE);
  });

  it('runs inside the lock it is given (one run across tabs)', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    m.addListItem.mockResolvedValue({ id: 'item-9' });
    const lock = vi.fn(async (run: () => Promise<unknown>) => run());

    await flushQueue(s, lock as unknown as Parameters<typeof flushQueue>[1]);

    expect(lock).toHaveBeenCalledTimes(1);
    expect(m.addListItem).toHaveBeenCalledTimes(1);
  });

  it('runs once at a time: a second flush while one runs shares it', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    let release: (v: unknown) => void = () => {};
    m.addListItem.mockReturnValue(new Promise((r) => (release = r)));

    const first = flushQueue(s);
    const second = flushQueue(s);
    release({ id: 'item-9' });

    expect(await first).toEqual(await second);
    expect(m.addListItem).toHaveBeenCalledTimes(1);
  });

  it('says whether a run is going, so only its starter reports it', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    let release: (v: unknown) => void = () => {};
    m.addListItem.mockReturnValue(new Promise((r) => (release = r)));

    expect(isFlushing()).toBe(false);
    const run = flushQueue(s);
    expect(isFlushing()).toBe(true);
    release({ id: 'item-9' });
    await run;
    await Promise.resolve();
    expect(isFlushing()).toBe(false);
  });

  it('re-reads the queue between changes, so a change added meanwhile is sent too', async () => {
    const s = store(enqueue(EMPTY_QUEUE, add));
    m.addListItem.mockImplementation(async () => {
      s.save(enqueue(s.get(), finish));
      return { id: 'item-9' };
    });
    m.finishTripRequest.mockResolvedValue({ id: 'trip-1' });

    expect((await flushQueue(s)).sent).toBe(2);
  });
});
