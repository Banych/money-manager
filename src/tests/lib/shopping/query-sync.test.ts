import { ShoppingRequestError, shoppingKeys } from '@/lib/shopping/client';
import {
  refreshListAfterChange,
  restoreItem,
  retryShoppingChange,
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

describe('retryShoppingChange', () => {
  it('retries a network failure or a server error once', () => {
    expect(retryShoppingChange(0, new TypeError('Failed to fetch'))).toBe(true);
    expect(
      retryShoppingChange(0, new ShoppingRequestError('Bad gateway', 502))
    ).toBe(true);
    expect(retryShoppingChange(1, new TypeError('Failed to fetch'))).toBe(
      false
    );
  });

  it('never retries a refusal', () => {
    expect(
      retryShoppingChange(0, new ShoppingRequestError('Already bought', 409))
    ).toBe(false);
    expect(
      retryShoppingChange(0, new ShoppingRequestError('Item not found', 404))
    ).toBe(false);
  });
});

describe('restoreItem', () => {
  type Row = { id: string; checkedAt: string | null };
  const a: Row = { id: 'a', checkedAt: null };
  const b: Row = { id: 'b', checkedAt: null };
  const c: Row = { id: 'c', checkedAt: null };

  it('puts back only that item, keeping other optimistic changes', () => {
    const previous = [a, b];
    const current: Row[] = [
      { id: 'a', checkedAt: 'now' },
      { id: 'b', checkedAt: 'now' },
    ];

    expect(restoreItem(current, previous, 'a')).toEqual([
      a,
      { id: 'b', checkedAt: 'now' },
    ]);
  });

  it('re-inserts a removed item at its old place', () => {
    expect(restoreItem([a, c], [a, b, c], 'b')).toEqual([a, b, c]);
  });

  it('does not re-insert a removed item when asked not to (a failed tick)', () => {
    const current = [a, c];
    expect(restoreItem(current, [a, b, c], 'b', { reinsert: false })).toBe(
      current
    );
  });

  it('leaves the list alone when the item was not there before', () => {
    const current = [a];
    expect(restoreItem(current, [a], 'x')).toBe(current);
    expect(restoreItem(undefined, [a], 'a')).toBeUndefined();
  });
});
