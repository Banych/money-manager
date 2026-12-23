import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import {
  deleteFailedMessage,
  deleteLineQuestion,
  deleteLineRows,
  lineTickIds,
  lineTickLabel,
  lineTickTarget,
  NotSentError,
  sendLineTicks,
  sendRowDelete,
} from '@/lib/shopping/line-actions';
import { ShoppingRequestError } from '@/lib/shopping/client';
import type { ShoppingListLine } from '@/lib/shopping/list-view';
import { retryShoppingChange } from '@/lib/shopping/query-sync';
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
    retry: () => false,
    wait: vi.fn(async () => {}),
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

  // Parking lot, 2026-12-09: read once before the loop, a row's send could
  // overtake a change queued meanwhile (the signal dropped during a row).
  it('queues the rest once changes must wait, asked again before each row', async () => {
    let waiting = false;
    const { deps, queued, sent } = tickDeps({
      mustQueue: () => waiting,
      send: vi.fn(async (id: string) => {
        sent.push(id);
        waiting = true;
      }),
    });

    const result = await sendLineTicks(['a', 'b', 'c'], true, deps);

    expect(sent).toEqual(['a']);
    expect(queued).toEqual([
      ['b', true],
      ['c', true],
    ]);
    expect(result).toEqual({ queued: ['b', 'c'], refused: [] });
  });

  it('queues a row instead of retrying it once changes must wait', async () => {
    let waiting = false;
    const { deps, queued } = tickDeps({
      mustQueue: () => waiting,
      send: vi.fn(async () => {
        throw new Refused('Internal Server Error');
      }),
      retry: (failures: number) => failures < 1,
      wait: vi.fn(async () => {
        waiting = true;
      }),
    });

    const result = await sendLineTicks(['a'], true, deps);

    expect(deps.send).toHaveBeenCalledTimes(1);
    expect(queued).toEqual([['a', true]]);
    expect(result).toEqual({ queued: ['a'], refused: [] });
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

describe('sendLineTicks after a server error', () => {
  const serverError = () => new ShoppingRequestError('Server error', 503);
  const retryDeps = () => tickDeps({ retry: retryShoppingChange });

  it('sends a row again once after a 5xx, after the pause', async () => {
    const { deps, send, sent } = retryDeps();
    let failed = false;
    send.mockImplementation(async (id: string) => {
      if (id === 'b' && !failed) {
        failed = true;
        throw serverError();
      }
      sent.push(id);
    });

    const result = await sendLineTicks(['a', 'b', 'c'], true, deps);

    expect(sent).toEqual(['a', 'b', 'c']);
    expect(send).toHaveBeenCalledTimes(4);
    expect(deps.wait).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ queued: [], refused: [] });
  });

  it('reports the row when the second send fails too, and sends the rest', async () => {
    const { deps, send, sent } = retryDeps();
    const second = serverError();
    let calls = 0;
    send.mockImplementation(async (id: string) => {
      if (id === 'b') {
        calls++;
        throw calls === 1 ? serverError() : second;
      }
      sent.push(id);
    });

    const result = await sendLineTicks(['a', 'b', 'c'], true, deps);

    expect(calls).toBe(2);
    expect(sent).toEqual(['a', 'c']);
    expect(result).toEqual({
      queued: [],
      refused: [{ id: 'b', error: second }],
    });
  });

  it('does not send a refused row again (4xx)', async () => {
    const { deps, send } = retryDeps();
    const conflict = new ShoppingRequestError('Already bought', 409);
    send.mockImplementation(async (id: string) => {
      if (id === 'a') throw conflict;
    });

    const result = await sendLineTicks(['a'], true, deps);

    expect(send).toHaveBeenCalledTimes(1);
    expect(deps.wait).not.toHaveBeenCalled();
    expect(result.refused).toEqual([{ id: 'a', error: conflict }]);
  });

  it('queues the row and the rest when the retry finds no signal', async () => {
    const { deps, send, queued, sent } = retryDeps();
    let calls = 0;
    send.mockImplementation(async (id: string) => {
      if (id === 'b') {
        calls++;
        throw calls === 1 ? serverError() : new Offline('no answer');
      }
      sent.push(id);
    });

    const result = await sendLineTicks(['a', 'b', 'c'], false, deps);

    expect(sent).toEqual(['a']);
    expect(queued).toEqual([
      ['b', false],
      ['c', false],
    ]);
    expect(result).toEqual({ queued: ['b', 'c'], refused: [] });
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

describe('sendRowDelete', () => {
  const timedOut = new DOMException('signal timed out', 'TimeoutError');
  /** Each attempt: 'offline', an error to throw, or 'ok'. */
  const run = (attempts: ('offline' | 'ok' | Error)[]) => {
    let attempt = 0;
    const remove = vi.fn(async () => {
      const now = attempts[attempt];
      if (now instanceof Error) throw now;
    });
    const result = sendRowDelete('a', {
      remove,
      isOnline: () => attempts[attempt] !== 'offline',
      retry: retryShoppingChange,
      wait: async () => {
        attempt += 1;
      },
    });
    return { remove, result };
  };

  it('sends nothing while offline', async () => {
    const { remove, result } = run(['offline', 'offline']);
    await expect(result).rejects.toBeInstanceOf(NotSentError);
    expect(remove).not.toHaveBeenCalled();
  });

  it('goes through when the signal is back for the second try', async () => {
    const { remove, result } = run(['offline', 'ok']);
    await expect(result).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledTimes(1);
  });

  // The first try may have deleted the row: "stays" could be false.
  it('keeps the unanswered error when the signal is gone for the retry', async () => {
    await expect(run([timedOut, 'offline']).result).rejects.toBe(timedOut);
  });

  it('keeps a server error when the signal is gone for the retry', async () => {
    const failed = new ShoppingRequestError('Request failed', 504);
    await expect(run([failed, 'offline']).result).rejects.toBe(failed);
  });

  it("ends with the server's answer after an unanswered try", async () => {
    const refusal = new ShoppingRequestError('Already bought', 409);
    await expect(run([timedOut, refusal]).result).rejects.toBe(refusal);
  });

  it('does not try again after a refusal', async () => {
    const refusal = new ShoppingRequestError('Already bought', 409);
    const { remove, result } = run([refusal, 'ok']);
    await expect(result).rejects.toBe(refusal);
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('deleteFailedMessage', () => {
  it('says there is no signal and the item stays when nothing was sent', () => {
    expect(deleteFailedMessage(new NotSentError(), 'Milk')).toBe(
      'No signal: Milk stays on the list. Try again when the signal is back.'
    );
  });

  it('says only some of a line stays when other rows of it went', () => {
    expect(deleteFailedMessage(new NotSentError(), 'Milk', true)).toBe(
      'No signal: some of Milk stays on the list. Try again when the signal is back.'
    );
  });

  it.each([
    ['the time limit', new DOMException('signal timed out', 'TimeoutError')],
    ['a lost connection', new TypeError('Failed to fetch')],
  ])('does not promise the item stays after %s', (_what, error) => {
    expect(deleteFailedMessage(error, 'Milk')).toBe(
      'No answer: Milk may still be on the list. Check it when the signal is back.'
    );
  });

  it("keeps the server's own message", () => {
    expect(
      deleteFailedMessage(
        new ShoppingRequestError('Already bought', 409),
        'Milk'
      )
    ).toBe('Already bought');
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
  addedById: 'u-vlad',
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

describe('lineTickTarget', () => {
  it('ticks every row of an unticked line', () => {
    expect(
      lineTickTarget(line([row('a', null), row('b', null)]), 'me')
    ).toEqual({ disabled: false, ids: ['a', 'b'], checked: true });
  });

  it('unticks your own ticked line', () => {
    expect(lineTickTarget(line([row('a', 'me')]), 'me')).toEqual({
      disabled: false,
      ids: ['a'],
      checked: false,
    });
  });

  it("is disabled on the partner's ticked line and sends nothing", () => {
    expect(lineTickTarget(line([row('a', 'partner')]), 'me')).toEqual({
      disabled: true,
      ids: [],
      checked: false,
    });
  });
});

describe('lineTickLabel', () => {
  it('says "Tick" on an unticked line', () => {
    expect(lineTickLabel(line([row('a', null)]), 'me')).toBe('Tick Onions');
  });

  it('says "Untick" on your own ticked line', () => {
    expect(lineTickLabel(line([row('a', 'me')]), 'me')).toBe('Untick Onions');
  });

  it("names whose basket the partner's line is in", () => {
    expect(
      lineTickLabel({ ...line([row('a', 'partner')]), checkedBy: 'Anna' }, 'me')
    ).toBe('Onions, ticked by Anna');
    expect(lineTickLabel(line([row('a', 'partner')]), 'me')).toBe(
      'Onions, ticked by your partner'
    );
  });
});

describe('deleteLineQuestion', () => {
  it('asks to remove the kind and says how many times it was added', () => {
    expect(deleteLineQuestion(line([row('a', null), row('b', null)]))).toEqual({
      title: 'Remove Onions from the list (added 2 times)?',
      description: 'Each was added separately.',
      action: 'Remove',
    });
  });

  it('names the dishes the rows were added for', () => {
    const withDishes = {
      ...line([row('a', null), row('b', null)]),
      dishes: 'Curry, Dal',
    };
    expect(deleteLineQuestion(withDishes).description).toBe(
      'They are on the list for Curry, Dal.'
    );
  });
});
