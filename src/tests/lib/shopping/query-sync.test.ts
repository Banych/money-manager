import { shoppingKeys } from '@/lib/shopping/client';
import {
  refreshListAfterChange,
  shoppingListRefetchInterval,
} from '@/lib/shopping/query-sync';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

describe('shoppingListRefetchInterval', () => {
  it('polls every 15 s, and not while a shopping change is on its way', () => {
    expect(shoppingListRefetchInterval(0)).toBe(15_000);
    expect(shoppingListRefetchInterval(1)).toBe(false);
  });
});

describe('refreshListAfterChange', () => {
  it('lets the change finish without waiting for the refetch', async () => {
    const queryClient = new QueryClient();
    // A refetch that never answers (a slow shop connection).
    vi.spyOn(queryClient, 'invalidateQueries').mockReturnValue(
      new Promise(() => {})
    );
    const observer = new MutationObserver(queryClient, {
      mutationKey: [...shoppingKeys.all, 'tick', 'item-1'],
      mutationFn: async () => 'saved',
      onSettled: () => refreshListAfterChange(queryClient),
    });

    await expect(observer.mutate()).resolves.toBe('saved');
    expect(queryClient.isMutating({ mutationKey: shoppingKeys.all })).toBe(0);
  });

  it('refetches only when the last shopping change settles', async () => {
    const queryClient = new QueryClient();
    const invalidate = vi
      .spyOn(queryClient, 'invalidateQueries')
      .mockResolvedValue(undefined);
    let releaseSecond: () => void = () => {};
    const first = new MutationObserver(queryClient, {
      mutationKey: [...shoppingKeys.all, 'tick', 'a'],
      mutationFn: async () => 'a',
      onSettled: () => refreshListAfterChange(queryClient),
    });
    const second = new MutationObserver(queryClient, {
      mutationKey: [...shoppingKeys.all, 'tick', 'b'],
      mutationFn: () =>
        new Promise<string>((resolve) => (releaseSecond = () => resolve('b'))),
      onSettled: () => refreshListAfterChange(queryClient),
    });

    const secondDone = second.mutate();
    await first.mutate();
    expect(invalidate).not.toHaveBeenCalled();

    releaseSecond();
    await secondDone;
    expect(invalidate).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: shoppingKeys.list() });
  });
});
