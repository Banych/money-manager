'use client';

import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import {
  fetchPendingTrips,
  fetchShoppingList,
  shoppingKeys,
} from '@/lib/shopping/client';
import { EMPTY_QUEUE, type QueueState } from '@/lib/shopping/offline-queue';
import { queueStore } from '@/lib/shopping/queue-store';
import {
  shoppingTabCounts,
  tabRowUser,
  type ShoppingTabCounts,
  type TabRowUser,
} from '@/lib/shopping/tabs';
import { useQuery } from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { useSyncExternalStore } from 'react';

/** What a server page already read for the tab row, so it counts at once. */
export interface ShoppingTabSeed {
  items?: ShoppingListItemJson[];
  trips?: PendingTripJson[];
  user?: TabRowUser;
}

/**
 * The tab row's counts on every shopping tab page. Reads the list and the
 * pending trips through their shared cache keys, but on purpose not through
 * `useShoppingList()`: that hook polls every 15 s, which Recipes and Prices
 * must not start. Each tab page passes what its server render read
 * (`seed`), so the counts are in the first paint; the list page and
 * Receipts also seed and refresh the same keys themselves. A failed fetch
 * leaves its count out.
 */
export function useShoppingTabCounts(
  seed: ShoppingTabSeed = {}
): ShoppingTabCounts {
  const { data: session } = useSession();
  const user = tabRowUser(session?.user, seed.user);
  const userId = user?.id;
  const queue: QueueState = useSyncExternalStore(
    queueStore.subscribe,
    () => (userId ? queueStore.snapshot(userId) : EMPTY_QUEUE),
    () => EMPTY_QUEUE
  );
  const { data: items } = useQuery({
    queryKey: shoppingKeys.list(),
    queryFn: fetchShoppingList,
    initialData: seed.items,
  });
  const { data: trips } = useQuery({
    queryKey: shoppingKeys.pendingTrips(),
    queryFn: fetchPendingTrips,
    initialData: seed.trips,
  });
  return shoppingTabCounts({ items, trips, queue, user });
}
