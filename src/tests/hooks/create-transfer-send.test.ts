import { useCreateTransfer } from '@/hooks/useTransfers';
import { savedChangeCount } from '@/lib/change-count';
import { createQueryClient } from '@/lib/query-client';
import type { CreateTransferBody } from '@/lib/transaction-entry';
import { TRANSFER_NO_ANSWER_MESSAGE } from '@/lib/transfers/view';
import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const body: CreateTransferBody = {
  fromAccountId: 'a1',
  toAccountId: 'a2',
  amount: 12.5,
  date: '2026-12-25T10:00:00.000Z',
  clientId: '7d1f3a52-0b0e-4a53-9d0b-6f0b7f1f0a11',
};

/** Sends one transfer through the form's hook. */
function send(answer: () => Promise<Response>) {
  const post = vi.fn((_url: string, _init: RequestInit) => answer());
  vi.stubGlobal('fetch', post);
  let mutateAsync:
    ReturnType<typeof useCreateTransfer>['mutateAsync'] | undefined;
  const Form = () => {
    mutateAsync = useCreateTransfer().mutateAsync;
    return null;
  };
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: createQueryClient() },
      createElement(Form)
    )
  );
  return { post, sent: mutateAsync!(body) };
}

describe('useCreateTransfer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    onlineManager.setOnline(true);
  });

  // The server may have saved it before the answer was lost.
  it('sends a transfer once when no answer comes', async () => {
    const { post, sent } = send(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(sent).rejects.toThrow(TRANSFER_NO_ANSWER_MESSAGE);
    expect(post).toHaveBeenCalledTimes(1);
    expect(JSON.parse(post.mock.calls[0][1].body as string)).toEqual(body);
  });

  it('says so at once while the client believes it is offline', async () => {
    onlineManager.setOnline(false);
    const { post, sent } = send(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(sent).rejects.toThrow(TRANSFER_NO_ANSWER_MESSAGE);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a gateway error', () => new Response('<html>', { status: 504 })],
    // The server could not tell whether it was saved.
    ['a server error', () => Response.json({ error: 'x' }, { status: 500 })],
    ['an answer cut off', () => new Response('{"id":', { status: 201 })],
  ])('takes %s as no answer', async (_, response) => {
    const { post, sent } = send(async () => response());
    await expect(sent).rejects.toThrow(TRANSFER_NO_ANSWER_MESSAGE);
    expect(post).toHaveBeenCalledTimes(1);
  });

  // Server-rendered balances render again on a counted change; a transfer
  // with no answer may have been saved.
  it('counts no answer and a server error as a possible change, a refusal as none', async () => {
    const before = savedChangeCount();
    const lost = send(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(lost.sent).rejects.toThrow();
    await vi.waitFor(() => expect(savedChangeCount()).toBe(before + 1));
    const failed = send(async () => Response.json({}, { status: 500 }));
    await expect(failed.sent).rejects.toThrow();
    await vi.waitFor(() => expect(savedChangeCount()).toBe(before + 2));
    const refused = send(async () => Response.json({}, { status: 404 }));
    await expect(refused.sent).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(savedChangeCount()).toBe(before + 2);
  });

  // A page refresh with no network would load the page and drop the form.
  it('counts it only once the signal is back', async () => {
    const before = savedChangeCount();
    const lost = send(async () => {
      onlineManager.setOnline(false);
      throw new TypeError('Failed to fetch');
    });
    await expect(lost.sent).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(savedChangeCount()).toBe(before);
    onlineManager.setOnline(true);
    await vi.waitFor(() => expect(savedChangeCount()).toBe(before + 1));
  });

  it("shows the server's refusal, sent once", async () => {
    const { post, sent } = send(async () =>
      Response.json({ error: 'Account not found' }, { status: 404 })
    );
    await expect(sent).rejects.toThrow('One of the accounts no longer exists.');
    expect(post).toHaveBeenCalledTimes(1);
  });
});
