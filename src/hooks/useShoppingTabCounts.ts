'use client';

import {
  fetchPendingTrips,
  fetchShoppingList,
  shoppingKeys,
} from '@/lib/shopping/client';
import { EMPTY_QUEUE, type QueueState } from '@/lib/shopping/offline-queue';
import { queueStore } from '@/lib/shopping/queue-store';
import { shoppingTabCounts, type ShoppingTabCounts } from '@/lib/shopping/tabs';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { useSyncExternalStore } from 'react';

/**
 * The tab row's counts on every shopping tab page. Reads the list and the
 * pending trips through their shared cache keys, but on purpose not through
 * `useShoppingList()`: that hook polls every 15 s, which Recipes and Prices
 * must not start. The list page and Receipts seed and refresh the same keys
 * themselves. A failed fetch leaves its count out.
 */
export function useShoppingTabCounts(): ShoppingTabCounts {
  const { data: session } = useSession();
  const user = session?.user?.id
    ? { id: session.user.id, name: session.user.name ?? null }
    : null;
  const userId = user?.id;
  const queue: QueueState = useSyncExternalStore(
    queueStore.subscribe,
    () => (userId ? queueStore.snapshot(userId) : EMPTY_QUEUE),
    () => EMPTY_QUEUE
  );
  const { data: items } = useQuery({
    queryKey: shoppingKeys.list(),
    queryFn: fetchShoppingList,
  });
  const { data: trips } = useQuery({
    queryKey: shoppingKeys.pendingTrips(),
    queryFn: fetchPendingTrips,
  });
  return shoppingTabCounts({ items, trips, queue, user });
}
