import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import {
  applyQueueToList,
  clearQueues,
  waitingChanges,
  discardFailed,
  dropLocalItem,
  EMPTY_QUEUE,
  enqueue,
  failedTripExpense,
  loadQueue,
  localItemId,
  queueKey,
  resolveItemId,
  saveQueue,
  settleChange,
  type QueuedChange,
  type QueueState,
} from '@/lib/shopping/offline-queue';
import { createTransactionValidator } from '@/lib/validators/transaction.validator';
import { describe, expect, it } from 'vitest';

const memoryStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};

const add: QueuedChange = {
  id: 'q1',
  at: '2026-12-04T10:00:00.000Z',
  type: 'add',
  input: { clientId: 'c1', kindName: 'Bread' },
  preview: { kindName: 'Bread' },
};
const tickLocal: QueuedChange = {
  id: 'q2',
  at: '2026-12-04T10:00:01.000Z',
  type: 'tick',
  itemId: localItemId('c1'),
  checked: true,
};
const finish: QueuedChange = {
  id: 'q3',
  at: '2026-12-04T10:05:00.000Z',
  type: 'finish',
  input: {
    clientId: 'f1',
    shopName: 'Lidl',
    payment: {
      mode: 'log',
      accountId: 'acc',
      amount: 12.5,
      date: '2026-12-04T10:05:00.000Z',
    },
  },
  shopName: 'Lidl',
};

describe('storage', () => {
  it('saves and loads the queue per user', () => {
    const storage = memoryStorage();
    const state = enqueue(EMPTY_QUEUE, add);

    saveQueue(storage, 'u1', state);

    expect(storage.data.has(queueKey('u1'))).toBe(true);
    expect(loadQueue(storage, 'u1')).toEqual(state);
    expect(loadQueue(storage, 'u2')).toEqual(EMPTY_QUEUE);
  });

  it('reads corrupt or foreign data as an empty queue', () => {
    const storage = memoryStorage();
    storage.setItem(queueKey('u1'), '{not json');
    expect(loadQueue(storage, 'u1')).toEqual(EMPTY_QUEUE);
    storage.setItem(queueKey('u1'), JSON.stringify({ changes: 'nope' }));
    expect(loadQueue(storage, 'u1')).toEqual(EMPTY_QUEUE);
    storage.setItem(
      queueKey('u1'),
      JSON.stringify({
        changes: [{ type: 'mystery' }],
        resolved: {},
        failed: [],
      })
    );
    expect(loadQueue(storage, 'u1').changes).toEqual([]);
  });

  it('keeps working when storage throws', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(loadQueue(broken, 'u1')).toEqual(EMPTY_QUEUE);
    expect(() => saveQueue(broken, 'u1', EMPTY_QUEUE)).not.toThrow();
    expect(loadQueue(null, 'u1')).toEqual(EMPTY_QUEUE);
  });
});

describe('settling changes', () => {
  it('resolves a local id after its add', () => {
    let state = enqueue(enqueue(EMPTY_QUEUE, add), tickLocal);
    expect(resolveItemId(state, localItemId('c1'))).toBeNull();

    state = settleChange(state, 'q1', { kind: 'sent', itemId: 'item-9' });

    expect(state.changes.map((c) => c.id)).toEqual(['q2']);
    expect(resolveItemId(state, localItemId('c1'))).toBe('item-9');
    expect(resolveItemId(state, 'item-3')).toBe('item-3');
  });

  it('drops a refused change, and keeps a refused finish as a failed draft', () => {
    let state = enqueue(enqueue(EMPTY_QUEUE, tickLocal), finish);

    state = settleChange(state, 'q2', {
      kind: 'refused',
      message: 'Already bought',
    });
    expect(state.changes.map((c) => c.id)).toEqual(['q3']);
    expect(state.failed).toEqual([]);

    state = settleChange(state, 'q3', {
      kind: 'refused',
      message: 'Nothing ticked',
    });
    expect(state.changes).toEqual([]);
    expect(state.failed).toEqual([
      {
        id: 'q3',
        message: 'Nothing ticked',
        at: finish.at,
        shopName: 'Lidl',
        payment: {
          accountId: 'acc',
          amount: 12.5,
          date: '2026-12-04T10:05:00.000Z',
        },
      },
    ]);

    expect(discardFailed(state, 'q3').failed).toEqual([]);
  });
});

describe('applyQueueToList', () => {
  const item = (
    id: string,
    overrides: Partial<ShoppingListItemJson> = {}
  ): ShoppingListItemJson => ({
    id,
    clientId: null,
    kind: { id: 'k-' + id, name: id, category: null },
    product: null,
    quantity: null,
    unit: null,
    note: null,
    recipe: null,
    addedBy: 'Partner',
    addedById: 'partner',
    checkedAt: null,
    checkedBy: null,
    checkedById: null,
    createdAt: '2026-12-04T09:00:00.000Z',
    ...overrides,
  });
  const user = { id: 'me', name: 'Vlad' };

  it('shows a pending add with its local id, and its pending tick', () => {
    const state: QueueState = enqueue(enqueue(EMPTY_QUEUE, add), tickLocal);

    const list = applyQueueToList([item('milk')], state, user);

    expect(list.map((i) => i.id)).toEqual(['milk', 'local:c1']);
    expect(list[1]).toMatchObject({
      clientId: 'c1',
      kind: { name: 'Bread', category: null },
      addedBy: null,
      addedById: 'me',
      checkedById: 'me',
      checkedBy: 'Vlad',
    });
    expect(list[1].checkedAt).not.toBeNull();
  });

  it("shows a pending add in its kind's category, with its product", () => {
    const dairy = { id: 'cat-d', name: 'Dairy & eggs', sortOrder: 3 };
    const state = enqueue(EMPTY_QUEUE, {
      ...add,
      input: { clientId: 'c1', kindName: 'Milk', brand: 'Pilos' },
      preview: {
        kindName: 'Milk',
        category: dairy,
        product: { brand: 'Pilos', name: null },
      },
    });

    const [pending] = applyQueueToList([], state, user);

    expect(pending.kind.category).toEqual(dairy);
    expect(pending.product).toEqual({
      id: 'local:c1',
      brand: 'Pilos',
      name: null,
    });
  });

  it('still loads an add saved before the preview had a category', () => {
    const storage = memoryStorage();
    storage.setItem(
      queueKey('me'),
      JSON.stringify({ ...EMPTY_QUEUE, changes: [add] })
    );

    const [pending] = applyQueueToList([], loadQueue(storage, 'me'), user);

    expect(pending.kind.category).toBeNull();
    expect(pending.product).toBeNull();
  });

  it('applies a pending untick and leaves other items alone', () => {
    const state = enqueue(EMPTY_QUEUE, {
      id: 'q',
      at: 'x',
      type: 'tick',
      itemId: 'milk',
      checked: false,
    });
    const ticked = item('milk', {
      checkedAt: 'y',
      checkedById: 'me',
      checkedBy: 'Vlad',
    });

    const list = applyQueueToList([ticked, item('eggs')], state, user);

    expect(list[0]).toMatchObject({
      checkedAt: null,
      checkedById: null,
      checkedBy: null,
    });
    expect(list[1]).toBe(list[1]);
  });

  it('does not duplicate an add the server already has (sent, answer lost)', () => {
    const state = enqueue(EMPTY_QUEUE, add);

    const list = applyQueueToList(
      [item('srv', { clientId: 'c1' })],
      state,
      user
    );

    expect(list.map((i) => i.id)).toEqual(['srv']);
  });

  it('returns the list itself when nothing waits', () => {
    const list = [item('milk')];
    expect(applyQueueToList(list, EMPTY_QUEUE, user)).toBe(list);
  });
});

describe('dropLocalItem', () => {
  it('cancels an offline add and the ticks queued for it', () => {
    const other: QueuedChange = {
      id: 'q9',
      at: 'z',
      type: 'tick',
      itemId: 'item-5',
      checked: true,
    };
    const state = enqueue(enqueue(enqueue(EMPTY_QUEUE, add), tickLocal), other);

    expect(dropLocalItem(state, 'c1').changes.map((c) => c.id)).toEqual(['q9']);
  });
});

describe('settling an add that is refused', () => {
  it('drops the ticks queued for its local id too, so nothing waits on it for ever', () => {
    const other: QueuedChange = {
      id: 'q9',
      at: 'z',
      type: 'tick',
      itemId: 'item-5',
      checked: true,
    };
    let state = enqueue(enqueue(enqueue(EMPTY_QUEUE, add), tickLocal), other);

    state = settleChange(state, 'q1', {
      kind: 'refused',
      message: 'Kind not found',
    });

    expect(state.changes.map((c) => c.id)).toEqual(['q9']);
  });
});

describe('the resolved map', () => {
  it("keeps a sent add's id for a tick queued a moment later", () => {
    let state = enqueue(EMPTY_QUEUE, add);
    state = settleChange(state, 'q1', { kind: 'sent', itemId: 'item-9' });

    expect(resolveItemId(state, localItemId('c1'))).toBe('item-9');
  });

  it('keeps only the 100 newest ids', () => {
    let state: QueueState = EMPTY_QUEUE;
    for (let i = 0; i < 105; i++) {
      state = enqueue(state, {
        ...add,
        id: 'a' + i,
        input: { clientId: 'c' + i, kindName: 'x' },
      });
      state = settleChange(state, 'a' + i, {
        kind: 'sent',
        itemId: 'item-' + i,
      });
    }

    expect(Object.keys(state.resolved)).toHaveLength(100);
    expect(resolveItemId(state, localItemId('c104'))).toBe('item-104');
    expect(resolveItemId(state, localItemId('c0'))).toBeNull();
  });
});

describe('a queued finish on the list', () => {
  const item = (
    id: string,
    overrides: Partial<ShoppingListItemJson> = {}
  ): ShoppingListItemJson => ({
    id,
    clientId: null,
    kind: { id: 'k-' + id, name: id, category: null },
    product: null,
    quantity: null,
    unit: null,
    note: null,
    recipe: null,
    addedBy: 'Partner',
    addedById: 'partner',
    checkedAt: null,
    checkedBy: null,
    checkedById: null,
    createdAt: '2026-12-04T09:00:00.000Z',
    ...overrides,
  });

  it("takes the user's ticked items off the list, as the server will", () => {
    const mine = item('milk', {
      checkedAt: 'x',
      checkedById: 'me',
      checkedBy: 'Vlad',
    });
    const theirs = item('eggs', {
      checkedAt: 'x',
      checkedById: 'partner',
      checkedBy: 'P',
    });
    const later: QueuedChange = {
      id: 'q4',
      at: 'later',
      type: 'tick',
      itemId: 'tea',
      checked: true,
    };
    const state = enqueue(enqueue(EMPTY_QUEUE, finish), later);

    const list = applyQueueToList([mine, theirs, item('tea')], state, {
      id: 'me',
      name: 'Vlad',
    });

    expect(list.map((i) => i.id)).toEqual(['eggs', 'tea']);
    expect(list[1].checkedById).toBe('me');
  });
});

describe('a queued delete', () => {
  it('loads from storage and hides its item on the list', () => {
    const storage = memoryStorage();
    const del: QueuedChange = {
      id: 'd1',
      at: 'x',
      type: 'delete',
      itemId: 'item-9',
    };
    saveQueue(storage, 'u1', enqueue(EMPTY_QUEUE, del));

    const state = loadQueue(storage, 'u1');

    expect(state.changes).toEqual([del]);
    const list = applyQueueToList(
      [
        {
          id: 'item-9',
          clientId: null,
          kind: { id: 'k', name: 'Bread', category: null },
          product: null,
          quantity: null,
          unit: null,
          note: null,
          recipe: null,
          addedBy: null,
          addedById: 'partner',
          checkedAt: null,
          checkedBy: null,
          checkedById: null,
          createdAt: 'x',
        },
      ],
      state,
      { id: 'me', name: 'Vlad' }
    );
    expect(list).toEqual([]);
  });
});

describe('a failed finish draft from storage', () => {
  it('keeps its payment, and still reads an old draft without one', () => {
    const storage = memoryStorage();
    storage.setItem(
      queueKey('u1'),
      JSON.stringify({
        changes: [],
        resolved: {},
        failed: [
          {
            id: 'f1',
            message: 'x',
            at: 'a',
            shopName: 'Lidl',
            payment: { accountId: 'acc', amount: 5, date: 'd' },
          },
          { id: 'f2', message: 'x', at: 'a', shopName: 'Aldi' },
          {
            id: 'f3',
            message: 'x',
            at: 'a',
            shopName: 'Bad',
            payment: { amount: 'five' },
          },
        ],
      })
    );

    const failed = loadQueue(storage, 'u1').failed;

    expect(failed.map((f) => [f.id, f.payment ?? null])).toEqual([
      ['f1', { accountId: 'acc', amount: 5, date: 'd' }],
      ['f2', null],
      ['f3', null],
    ]);
  });
});

describe('failedTripExpense', () => {
  const refuse = (state: QueueState, change: QueuedChange) =>
    settleChange(enqueue(state, change), change.id, {
      kind: 'refused',
      message: 'Account not found',
    });

  it("is the trip's payment under the trip's own id, also after a reload", () => {
    const storage = memoryStorage();
    const state = refuse(EMPTY_QUEUE, finish);
    saveQueue(storage, 'u1', state);

    const expense = failedTripExpense(state.failed[0]);

    expect(expense).toEqual({
      amount: 12.5,
      type: 'EXPENSE',
      date: '2026-12-04T10:05:00.000Z',
      accountId: 'acc',
      category: 'Food & Groceries',
      description: 'Lidl',
      clientId: 'q3',
    });
    expect(failedTripExpense(loadQueue(storage, 'u1').failed[0])).toEqual(
      expense
    );
    expect(createTransactionValidator.parse(expense).clientId).toBe('q3');
  });

  it('gives two trips alike in everything else an id each', () => {
    const { failed } = refuse(refuse(EMPTY_QUEUE, finish), {
      ...finish,
      id: 'q4',
    });

    expect(failed.map((f) => failedTripExpense(f)?.clientId)).toEqual([
      'q3',
      'q4',
    ]);
  });

  it('is null for a trip that kept no payment', () => {
    expect(
      failedTripExpense({
        id: 'q3',
        message: 'Account not found',
        at: '2026-12-04T10:05:00.000Z',
        shopName: 'Lidl',
      })
    ).toBeNull();
  });
});

describe('loading malformed changes', () => {
  it('drops a finish without a readable payment, and a non-number serverErrors', () => {
    const storage = memoryStorage();
    storage.setItem(
      queueKey('u1'),
      JSON.stringify({
        changes: [
          {
            id: 'f1',
            at: 'x',
            type: 'finish',
            input: { clientId: 'c' },
            shopName: 'S',
          },
          {
            id: 'f2',
            at: 'x',
            type: 'finish',
            input: { clientId: 'c', payment: { mode: 'log', accountId: 'a' } },
            shopName: 'S',
          },
          {
            id: 'f3',
            at: 'x',
            type: 'finish',
            input: {
              clientId: 'c',
              payment: { mode: 'attach', transactionId: 't' },
            },
            shopName: 'S',
          },
          {
            id: 't1',
            at: 'x',
            type: 'tick',
            itemId: 'i',
            checked: true,
            serverErrors: 'two',
          },
          {
            id: 'a1',
            at: 'x',
            type: 'add',
            input: { clientId: 'c2' },
            preview: { kindName: 'K' },
          },
          finish,
        ],
        resolved: {},
        failed: [],
      })
    );

    expect(loadQueue(storage, 'u1').changes.map((c) => c.id)).toEqual([
      'f3',
      'q3',
    ]);
  });
});

describe('clearQueues', () => {
  const storageWith = (entries: Record<string, string>) => {
    const data = new Map(Object.entries(entries));
    return {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      removeItem: (k: string) => void data.delete(k),
      data,
    };
  };

  // Sign-out on a shared browser: no item names or amounts stay behind.
  it("removes every user's queue and nothing else", () => {
    const storage = storageWith({
      [queueKey('u1')]: '{}',
      [queueKey('u2')]: '{}',
      'money-manager:shopping-view': 'tiles',
    });
    clearQueues(storage);
    expect([...storage.data.keys()]).toEqual(['money-manager:shopping-view']);
  });

  it('does nothing without storage', () => {
    expect(() => clearQueues(null)).not.toThrow();
  });
});

describe('waitingChanges', () => {
  it("counts waiting and failed changes over every user's queue", () => {
    const data = new Map<string, string>([
      [queueKey('u1'), JSON.stringify({ ...EMPTY_QUEUE, changes: [add] })],
      [
        queueKey('u2'),
        JSON.stringify({
          ...EMPTY_QUEUE,
          changes: [add],
          failed: [
            { id: 'f1', message: 'Refused', at: add.at, shopName: 'Lidl' },
          ],
        }),
      ],
      ['money-manager:shopping-view', 'rows'],
    ]);
    const storage = {
      get length() {
        return data.size;
      },
      key: (i: number) => [...data.keys()][i] ?? null,
      getItem: (k: string) => data.get(k) ?? null,
    };
    expect(waitingChanges(storage)).toBe(3);
  });

  it('is zero without storage', () => {
    expect(waitingChanges(null)).toBe(0);
  });
});
