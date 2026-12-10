import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  EntryNoAnswerError,
  EntryRequestError,
  formQueues,
  postEntry,
} from '@/lib/transactions/entry-client';

const input = {
  amount: 12.5,
  type: 'EXPENSE' as const,
  date: '2026-12-10T10:00:00.000Z',
  accountId: 'acc',
  clientId: 'c1',
};

const answer = (status: number, body: unknown, json = true) =>
  new Response(json ? JSON.stringify(body) : String(body), {
    status,
    headers: json ? { 'Content-Type': 'application/json' } : {},
  });

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('postEntry', () => {
  it('posts the entry as JSON with a time limit', async () => {
    const fetch = vi.fn(async () => answer(201, { id: 't1' }));
    vi.stubGlobal('fetch', fetch);
    await expect(postEntry(input)).resolves.toEqual({ id: 't1' });
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/transactions');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual(input);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('resolves a resend answered 200 with the stored entry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer(200, { id: 'stored' }))
    );
    await expect(postEntry(input)).resolves.toEqual({ id: 'stored' });
  });

  it("throws the server's message and status for a refusal", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer(409, { error: 'Account changed' }))
    );
    const error = await postEntry(input).catch((e) => e);
    expect(error).toBeInstanceOf(EntryRequestError);
    expect(error.message).toBe('Account changed');
    expect(error.status).toBe(409);
  });

  it("prefers the validation detail to the route's generic error", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        answer(400, {
          error: 'Invalid transaction data',
          details: [{ message: 'Date cannot be in the future' }],
        })
      )
    );
    await expect(postEntry(input)).rejects.toThrow(
      'Date cannot be in the future'
    );
  });

  it('falls back to a plain message for an answer that is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer(502, 'Bad gateway', false))
    );
    const error = await postEntry(input).catch((e) => e);
    expect(error).toBeInstanceOf(EntryRequestError);
    expect(error.message).toBe('Failed to create transaction');
    expect(error.status).toBe(502);
  });

  it('throws EntryNoAnswerError when the fetch fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      })
    );
    await expect(postEntry(input)).rejects.toBeInstanceOf(EntryNoAnswerError);
  });

  it('throws EntryNoAnswerError when the answer body never arrives', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 201,
        json: async () => {
          throw new DOMException('signal timed out', 'TimeoutError');
        },
      }))
    );
    await expect(postEntry(input)).rejects.toBeInstanceOf(EntryNoAnswerError);
  });

  it('throws EntryNoAnswerError when the time limit cuts it off', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('signal timed out', 'TimeoutError');
      })
    );
    await expect(postEntry(input)).rejects.toBeInstanceOf(EntryNoAnswerError);
  });
});

describe('formQueues', () => {
  it('queues after no answer and after a gateway error', () => {
    expect(formQueues(new EntryNoAnswerError())).toBe(true);
    for (const status of [502, 503, 504]) {
      expect(formQueues(new EntryRequestError('x', status))).toBe(true);
    }
  });

  it('keeps the entry in the form for a refusal or a 500', () => {
    for (const status of [400, 404, 409, 500]) {
      expect(formQueues(new EntryRequestError('x', status))).toBe(false);
    }
    expect(formQueues(new Error('x'))).toBe(false);
  });
});
