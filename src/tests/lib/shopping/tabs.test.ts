import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import {
  EMPTY_QUEUE,
  enqueue,
  type QueuedChange,
} from '@/lib/shopping/offline-queue';
import {
  shoppingTabCounts,
  shoppingTabItems,
  tabRowUser,
} from '@/lib/shopping/tabs';
import { describe, expect, it } from 'vitest';

const row = (
  id: string,
  kindName: string,
  overrides: Partial<ShoppingListItemJson> = {}
): ShoppingListItemJson => ({
  id,
  clientId: null,
  kind: { id: 'k-' + kindName, name: kindName, category: null },
  product: null,
  quantity: null,
  unit: null,
  note: null,
  recipe: null,
  addedBy: 'Vlad',
  addedById: 'u-vlad',
  checkedAt: null,
  checkedBy: null,
  checkedById: null,
  createdAt: '2026-12-06T10:00:00.000Z',
  ...overrides,
});

const queuedAdd = (clientId: string, kindName: string): QueuedChange => ({
  id: 'q-' + clientId,
  at: '2026-12-06T10:05:00.000Z',
  type: 'add',
  input: { clientId, kindName },
  preview: { kindName },
});

const trip = (id: string): PendingTripJson => ({
  id,
  createdAt: '2026-12-06T10:00:00.000Z',
  shopName: 'Lidl',
  amount: 12.3,
  currency: 'EUR',
  lineCount: 2,
});

const user = { id: 'u1', name: 'Vlad' };

describe('shoppingTabItems', () => {
  it('lists the four tabs in order with their pages', () => {
    const tabs = shoppingTabItems({ list: 3, receipts: 2 });
    expect(tabs.map((t) => [t.key, t.href, t.label])).toEqual([
      ['list', '/shopping', 'List'],
      ['recipes', '/shopping/recipes', 'Recipes'],
      ['prices', '/shopping/prices', 'Prices'],
      ['receipts', '/shopping/trips', 'Receipts'],
    ]);
    expect(tabs.map((t) => t.count)).toEqual([3, null, null, 2]);
  });

  it('shows no count for an unknown or zero count', () => {
    expect(
      shoppingTabItems({ list: null, receipts: 0 }).map((t) => t.count)
    ).toEqual([null, null, null, null]);
  });
});

describe('tabRowUser', () => {
  const server = { id: 'u1', name: 'Vlad' };

  it("takes the server page's user while the session has not loaded", () => {
    expect(tabRowUser(undefined, server)).toEqual(server);
  });

  it('takes the session user once it has one', () => {
    expect(tabRowUser({ id: 'u2', name: 'Ola' }, server)).toEqual({
      id: 'u2',
      name: 'Ola',
    });
  });

  it('reads a session user without a name as a null name', () => {
    expect(tabRowUser({ id: 'u2' }, undefined)).toEqual({
      id: 'u2',
      name: null,
    });
  });

  it('falls back to the server user for a session user without an id', () => {
    expect(tabRowUser({ name: 'Ola' }, server)).toEqual(server);
  });

  it('answers null with neither', () => {
    expect(tabRowUser(undefined, undefined)).toBeNull();
  });

  it('lets queued adds count on the first render, before the session', () => {
    const queue = enqueue(EMPTY_QUEUE, queuedAdd('c1', 'Eggs'));
    expect(
      shoppingTabCounts({
        items: [row('a', 'Milk')],
        trips: [],
        queue,
        user: tabRowUser(undefined, server),
      }).list
    ).toBe(2);
  });
});

describe('shoppingTabCounts', () => {
  const counts = (
    items: ShoppingListItemJson[] | undefined,
    queue = EMPTY_QUEUE,
    who: typeof user | null = user,
    trips: PendingTripJson[] | undefined = []
  ) => shoppingTabCounts({ items, trips, queue, user: who });

  it('counts lines, not rows: two unticked rows of one kind are one line', () => {
    expect(
      counts([row('a', 'Milk'), row('b', 'Milk'), row('c', 'Bread')]).list
    ).toBe(2);
  });

  it("counts each person's ticked rows of a kind as their own line", () => {
    const ticked = {
      checkedAt: '2026-12-06T10:01:00.000Z',
      checkedById: 'u1',
      checkedBy: 'Vlad',
    };
    expect(counts([row('a', 'Milk'), row('b', 'Milk', ticked)]).list).toBe(2);
  });

  it('counts a queued add of a new kind as one more line', () => {
    const queue = enqueue(EMPTY_QUEUE, queuedAdd('c1', 'Eggs'));
    expect(counts([row('a', 'Milk')], queue).list).toBe(2);
  });

  it("joins a queued add to its kind's line", () => {
    const queue = enqueue(EMPTY_QUEUE, queuedAdd('c1', 'milk'));
    expect(counts([row('a', 'Milk')], queue).list).toBe(1);
  });

  it('ignores the queue while the user is not known', () => {
    const queue = enqueue(EMPTY_QUEUE, queuedAdd('c1', 'Eggs'));
    expect(counts([row('a', 'Milk')], queue, null).list).toBe(1);
  });

  it('counts every pending trip', () => {
    expect(
      counts([], EMPTY_QUEUE, user, [trip('t1'), trip('t2'), trip('t3')])
        .receipts
    ).toBe(3);
  });

  it('answers null while the list or trips are not loaded', () => {
    expect(
      shoppingTabCounts({
        items: undefined,
        trips: undefined,
        queue: EMPTY_QUEUE,
        user: null,
      })
    ).toEqual({ list: null, receipts: null });
  });
});
