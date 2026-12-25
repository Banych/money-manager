import { useCreateTransaction } from '@/hooks/useTransactions';
import { createQueryClient } from '@/lib/query-client';
import type { CreateTransactionData } from '@/lib/validators/transaction.validator';
import {
  focusManager,
  onlineManager,
  QueryClientProvider,
} from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const input: CreateTransactionData = {
  accountId: 'a1',
  amount: 12.5,
  type: 'EXPENSE',
  date: '2026-12-25T10:00:00.000Z',
  clientId: '7d1f3a52-0b0e-4a53-9d0b-6f0b7f1f0a11',
};

/** Sends one entry through the form's hook; `during` runs mid-send. */
function send(during: () => void) {
  const post = vi.fn(async () => {
    during();
    throw new TypeError('Failed to fetch');
  });
  vi.stubGlobal('fetch', post);
  const queue = vi.fn();
  let mutate: ReturnType<typeof useCreateTransaction>['mutate'] | undefined;
  const Form = () => {
    mutate = useCreateTransaction({ queue }).mutate;
    return null;
  };
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: createQueryClient() },
      createElement(Form)
    )
  );
  mutate?.(input);
  return { post, queue };
}

describe('useCreateTransaction', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    onlineManager.setOnline(true);
    focusManager.setFocused(undefined);
  });

  // React Query's own retry would wait for the signal or the app's focus.
  it.each([
    ['the signal drops', () => onlineManager.setOnline(false)],
    ['the app is hidden', () => focusManager.setFocused(false)],
    ['nothing else changes', () => {}],
  ])(
    'queues an entry with no answer at once, after one send, when %s',
    async (_, during) => {
      const { post, queue } = send(during);
      await vi.waitFor(() => expect(queue).toHaveBeenCalledWith(input), 500);
      expect(post).toHaveBeenCalledTimes(1);
    }
  );

  it('sends even while the client believes it is offline', async () => {
    onlineManager.setOnline(false);
    const { post, queue } = send(() => {});
    await vi.waitFor(() => expect(queue).toHaveBeenCalledWith(input), 500);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
