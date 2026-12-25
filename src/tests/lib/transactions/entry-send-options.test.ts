import { createQueryClient } from '@/lib/query-client';
import {
  ENTRY_SEND_OPTIONS,
  EntryNoAnswerError,
} from '@/lib/transactions/entry-client';
import {
  focusManager,
  MutationObserver,
  onlineManager,
} from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Sends one entry through the app's client; `during` runs mid-send. */
function send(during: () => void) {
  const post = vi.fn(async () => {
    during();
    throw new EntryNoAnswerError();
  });
  const onError = vi.fn();
  const observer = new MutationObserver(createQueryClient(), {
    mutationFn: post,
    onError,
    ...ENTRY_SEND_OPTIONS,
  });
  void observer.mutate(undefined).catch(() => {});
  return { post, onError };
}

describe('ENTRY_SEND_OPTIONS', () => {
  afterEach(() => {
    onlineManager.setOnline(true);
    focusManager.setFocused(undefined);
  });

  it.each([
    ['the signal drops', () => onlineManager.setOnline(false)],
    ['the app is hidden', () => focusManager.setFocused(false)],
    ['nothing else changes', () => {}],
  ])(
    'reports no answer at once, after one send, when %s',
    async (_, during) => {
      const { post, onError } = send(during);
      await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1), 500);
      expect(post).toHaveBeenCalledTimes(1);
    }
  );

  it('sends even while the client believes it is offline', async () => {
    onlineManager.setOnline(false);
    const { post, onError } = send(() => {});
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1), 500);
    expect(post).toHaveBeenCalledTimes(1);
  });
});
