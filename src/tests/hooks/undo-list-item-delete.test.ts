import { useDeleteListItem } from '@/hooks/useShoppingList';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { createQueryClient } from '@/lib/query-client';
import { shoppingKeys } from '@/lib/shopping/client';
import { localItemId } from '@/lib/shopping/offline-queue';
import { queueStore } from '@/lib/shopping/queue-store';
import { QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toast = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const USER = 'u1';

const milk: ShoppingListItemJson = {
  id: 'i1',
  clientId: null,
  kind: {
    id: 'k1',
    name: 'Milk',
    category: { id: 'c1', name: 'Dairy', sortOrder: 1 },
  },
  product: null,
  quantity: 2,
  unit: 'L',
  note: 'the blue one',
  recipe: null,
  addedBy: null,
  addedById: USER,
  checkedAt: null,
  checkedBy: null,
  checkedById: null,
  createdAt: '2026-12-26T10:00:00.000Z',
};
const ownTick = {
  ...milk,
  checkedAt: '2026-12-26T10:05:00.000Z',
  checkedById: USER,
};

type Answer = () => Response;
const noAnswer: Answer = () => {
  throw new TypeError('Failed to fetch');
};
const ok =
  (body: unknown, status = 200): Answer =>
  () =>
    Response.json(body, { status });

let online = true;
let answers: Record<string, Answer>;
let sent: { method: string; url: string; body: Record<string, unknown> }[];

const requests = (method: string) => sent.filter((r) => r.method === method);
const waiting = () => queueStore.snapshot(USER).changes;

/** Deletes `item` through the list's hook; answers the toast's Undo. */
async function deleteItem(item: ShoppingListItemJson) {
  const client = createQueryClient();
  client.setQueryData(shoppingKeys.list(), [item]);
  let mutate: ReturnType<typeof useDeleteListItem>['mutate'] | undefined;
  const List = () => {
    mutate = useDeleteListItem(USER).mutate;
    return null;
  };
  renderToStaticMarkup(
    createElement(QueryClientProvider, { client }, createElement(List))
  );
  mutate?.(item);
  await vi.waitFor(() => expect(toast).toHaveBeenCalled());
  const undo = toast.mock.calls[0][1].action.onClick as () => void;
  const settled = () =>
    vi.waitFor(() => expect(client.isMutating()).toBe(0), 3000);
  return { client, undo, settled };
}

describe('Undo after deleting a list item', () => {
  beforeEach(() => {
    online = true;
    sent = [];
    answers = {
      DELETE: () => new Response(null, { status: 204 }),
      POST: ok({ ...milk, id: 'i2' }, 201),
      PATCH: ok({ ...ownTick, id: 'i2' }),
      GET: ok([]),
    };
    vi.stubGlobal('navigator', {
      get onLine() {
        return online;
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: RequestInit = {}) => {
        const method = init.method ?? 'GET';
        sent.push({
          method,
          url,
          body: init.body ? JSON.parse(String(init.body)) : {},
        });
        return answers[method]();
      })
    );
  });
  afterEach(() => {
    queueStore.clearAll();
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('waits in the queue with no signal, sending nothing', async () => {
    const { undo, settled } = await deleteItem(milk);
    online = false;
    undo();
    await settled();

    expect(requests('POST')).toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
    expect(waiting()).toEqual([
      expect.objectContaining({
        type: 'add',
        input: {
          clientId: expect.any(String),
          kindId: 'k1',
          quantity: 2,
          unit: 'L',
          note: 'the blue one',
        },
        preview: {
          kindName: 'Milk',
          category: milk.kind.category,
          product: null,
        },
      }),
    ]);
  });

  it('queues your own tick behind the add', async () => {
    const { undo, settled } = await deleteItem(ownTick);
    online = false;
    undo();
    await settled();

    const [add, tick] = waiting();
    const clientId = add.type === 'add' ? add.input.clientId : '';
    expect(waiting()).toHaveLength(2);
    expect(tick).toMatchObject({
      type: 'tick',
      itemId: localItemId(clientId),
      checked: true,
    });
  });

  it('queues an add that got no answer, to resend under the same id', async () => {
    answers.POST = noAnswer;
    const { undo, settled } = await deleteItem(milk);
    undo();
    await settled();
    // Online, the queue is tried at once: the second send.
    await vi.waitFor(() => expect(requests('POST')).toHaveLength(2));

    expect(toast.error).not.toHaveBeenCalled();
    expect(waiting()).toHaveLength(1);
    const ids = new Set(requests('POST').map((r) => r.body.clientId));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toEqual(expect.any(String));
  });

  it('adds and ticks at once with signal', async () => {
    const { client, undo, settled } = await deleteItem(ownTick);
    answers.GET = () => new Response(null, { status: 503 });
    undo();
    await settled();

    expect(requests('POST')).toHaveLength(1);
    expect(requests('PATCH')).toEqual([
      expect.objectContaining({
        url: '/api/shopping/items/i2',
        body: { checked: true },
      }),
    ]);
    expect(waiting()).toHaveLength(0);
    expect(client.getQueryData(shoppingKeys.list())).toEqual([
      expect.objectContaining({ id: 'i2', checkedById: USER }),
    ]);
  });

  it("does not take over the partner's tick", async () => {
    const { undo, settled } = await deleteItem({
      ...ownTick,
      checkedById: 'u2',
    });
    undo();
    await settled();
    expect(requests('POST')).toHaveLength(1);
    expect(requests('PATCH')).toHaveLength(0);
  });

  it('queues only the tick when the signal drops after the add', async () => {
    answers.PATCH = noAnswer;
    const { undo, settled } = await deleteItem(ownTick);
    undo();
    await settled();
    expect(waiting()).toEqual([
      expect.objectContaining({ type: 'tick', itemId: 'i2', checked: true }),
    ]);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows the server's refusal and queues nothing", async () => {
    answers.POST = ok({ error: 'No such kind' }, 400);
    const { undo, settled } = await deleteItem(milk);
    undo();
    await settled();
    expect(toast.error).toHaveBeenCalledWith('No such kind');
    expect(waiting()).toHaveLength(0);
  });

  it.each([
    ['with signal', true],
    ['without signal', false],
  ])('adds the item once on a double tap %s', async (_, signal) => {
    const { undo, settled } = await deleteItem(milk);
    online = signal;
    undo();
    undo();
    await settled();
    expect(requests('POST')).toHaveLength(signal ? 1 : 0);
    expect(waiting()).toHaveLength(signal ? 0 : 1);
  });
});
