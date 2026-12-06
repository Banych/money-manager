import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import { groupShoppingList } from '@/lib/shopping/list-view';
import {
  applyQueueToList,
  type QueueState,
} from '@/lib/shopping/offline-queue';

export type ShoppingTabKey = 'list' | 'recipes' | 'prices' | 'receipts';

/** The tab row's counts; null while the data behind one has not loaded. */
export interface ShoppingTabCounts {
  list: number | null;
  receipts: number | null;
}

export interface ShoppingTab {
  key: ShoppingTabKey;
  href: string;
  label: string;
  /** Shown beside the label; null shows none. */
  count: number | null;
}

const shown = (count: number | null) => (count ? count : null);

/**
 * The shopping section's four tabs, in order. List and Receipts carry their
 * counts (none while unknown or zero), the same on every tab page.
 */
export function shoppingTabItems(counts: ShoppingTabCounts): ShoppingTab[] {
  return [
    {
      key: 'list',
      href: '/shopping',
      label: 'List',
      count: shown(counts.list),
    },
    {
      key: 'recipes',
      href: '/shopping/recipes',
      label: 'Recipes',
      count: null,
    },
    { key: 'prices', href: '/shopping/prices', label: 'Prices', count: null },
    {
      key: 'receipts',
      href: '/shopping/trips',
      label: 'Receipts',
      count: shown(counts.receipts),
    },
  ];
}

/**
 * The counts as the list page shows them: the list's lines (merged rows,
 * `groupShoppingList()`) with this phone's waiting changes applied once the
 * user is known, and the trips still waiting for prices.
 */
export function shoppingTabCounts({
  items,
  trips,
  queue,
  user,
}: {
  items: ShoppingListItemJson[] | undefined;
  trips: PendingTripJson[] | undefined;
  queue: QueueState;
  user: { id: string; name: string | null } | null;
}): ShoppingTabCounts {
  let list: number | null = null;
  if (items) {
    const shownItems = user ? applyQueueToList(items, queue, user) : items;
    list = groupShoppingList(shownItems).reduce(
      (sum, group) => sum + group.lines.length,
      0
    );
  }
  return { list, receipts: trips ? trips.length : null };
}
