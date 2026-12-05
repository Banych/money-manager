import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import {
  deleteLineRows,
  lineTickIds,
  sendLineTicks,
} from '@/lib/shopping/line-actions';
import type { ShoppingListLine } from '@/lib/shopping/list-view';
import { describe, expect, it, vi } from 'vitest';

class Offline extends Error {}
class Refused extends Error {}

const tickDeps = (
  overrides: Partial<Parameters<typeof sendLineTicks>[2]> = {}
) => {
  const queued: [string, boolean][] = [];
  const sent: string[] = [];
  const send = vi.fn(async (id: string, _checked: boolean) => {
    sent.push(id);
  });
  const deps = {
    send,
    queue: vi.fn((id: string, checked: boolean) => {
      queued.push([id, checked]);
    }),
    mustQueue: () => false,
    shouldQueue: (error: unknown) => error instanceof Offline,
    isLocal: (id: string) => id.startsWith('local:'),
    ...overrides,
  };
  return { deps, send, queued, sent };
};

describe('sendLineTicks', () => {
  it('queues every row in order and sends nothing when changes must wait', async () => {
    const { deps, send, queued } = tickDeps({ mustQueue: () => true });

    const result = await sendLineTicks(['a', 'b'], true, deps);

    expect(send).not.toHaveBeenCalled();
    expect(queued).toEqual([
      ['a', true],
      ['b', true],
    ]);
    expect(result).toEqual({ queued: ['a', 'b'], refused: [] });
  });

  it('queues a row that is not on the server yet and sends the others', async () => {
    const { deps, queued, sent } = tickDeps();

    const result = await sendLineTicks(['a', 'local:c1', 'b'], true, deps);

    expect(sent).toEqual(['a', 'b']);
    expect(queued).toEqual([['local:c1', true]]);
    expect(result.queued).toEqual(['local:c1']);
  });

  it('queues the failed row and every one after it when the signal drops', async () => {
    const { deps, send, queued, sent } = tickDeps();
    send.mockImplementation(async (id: string) => {
      if (id === 'b') throw new Offline('no answer');
      sent.push(id);
    });

    const result = await sendLineTicks(['a', 'b', 'c'], false, deps);

    expect(sent).toEqual(['a']);
    expect(send).not.toHaveBeenCalledWith('c', false);
    expect(queued).toEqual([
      ['b', false],
      ['c', false],
    ]);
    expect(result).toEqual({ queued: ['b', 'c'], refused: [] });
  });

  it('reports a refused row and still sends the rest', async () => {
    const { deps, send, sent } = tickDeps();
    const conflict = new Refused('Already bought');
    send.mockImplementation(async (id: string) => {
      if (id === 'b') throw conflict;
      sent.push(id);
    });

    const result = await sendLineTicks(['a', 'b', 'c'], true, deps);

    expect(sent).toEqual(['a', 'c']);
    expect(result).toEqual({
      queued: [],
      refused: [{ id: 'b', error: conflict }],
    });
  });
});

describe('deleteLineRows', () => {
  it('drops rows waiting to be sent and removes the others on the server', async () => {
    const remove = vi.fn(async () => {});
    const dropLocal = vi.fn();

    const result = await deleteLineRows(
      [
        { id: 'a', clientId: null },
        { id: 'local:c1', clientId: 'c1' },
      ],
      {
        remove,
        dropLocal,
        isLocal: (item) => item.id === `local:${item.clientId}`,
      }
    );

    expect(remove).toHaveBeenCalledTimes(1);
    expect(remove).toHaveBeenCalledWith('a');
    expect(dropLocal).toHaveBeenCalledWith('c1');
    expect(result).toEqual({ refused: [] });
  });

  it('keeps going after a refusal and reports it', async () => {
    const error = new Refused('Ticked by your partner');
    const remove = vi.fn(async (id: string) => {
      if (id === 'a') throw error;
    });

    const result = await deleteLineRows(
      [
        { id: 'a', clientId: null },
        { id: 'b', clientId: null },
      ],
      { remove, dropLocal: vi.fn(), isLocal: () => false }
    );

    expect(remove).toHaveBeenCalledWith('b');
    expect(result).toEqual({ refused: [{ id: 'a', error }] });
  });
});

const row = (id: string, checkedById: string | null): ShoppingListItemJson => ({
  id,
  clientId: null,
  kind: { id: 'k', name: 'Onions', category: null },
  product: null,
  quantity: null,
  unit: null,
  note: null,
  recipe: null,
  addedBy: 'Vlad',
  checkedAt: checkedById ? '2026-12-04T11:00:00.000Z' : null,
  checkedBy: null,
  checkedById,
  createdAt: '2026-12-04T10:00:00.000Z',
});
const line = (items: ShoppingListItemJson[]): ShoppingListLine => ({
  key: 'onions',
  kind: items[0].kind,
  items,
  checked: items[0].checkedAt !== null,
  checkedById: items[0].checkedById,
  checkedBy: null,
  total: null,
  dishes: null,
  brand: null,
});

describe('lineTickIds', () => {
  it('ticks every row of an unticked line', () => {
    expect(lineTickIds(line([row('a', null), row('b', null)]), 'me')).toEqual([
      'a',
      'b',
    ]);
  });

  it('unticks every row of your own ticked line', () => {
    expect(lineTickIds(line([row('a', 'me'), row('b', 'me')]), 'me')).toEqual([
      'a',
      'b',
    ]);
  });

  it("changes nothing on the partner's ticked line", () => {
    expect(lineTickIds(line([row('a', 'partner')]), 'me')).toEqual([]);
  });
});
