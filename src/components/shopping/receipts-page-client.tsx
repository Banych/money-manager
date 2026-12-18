'use client';

import PendingTrips from '@/components/shopping/pending-trips';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import type { ShoppingTabSeed } from '@/hooks/useShoppingTabCounts';
import { usePendingTrips } from '@/hooks/useShoppingTrips';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';

/**
 * The Receipts tab's body: the tabs and the trips waiting for prices. The
 * server's trips seed the query the tab row counts, so its count follows
 * the list below it; `tabSeed` gives the row the list's count at once.
 */
export default function ReceiptsPageClient({
  initialTrips,
  tabSeed,
  timeZone,
}: {
  initialTrips: PendingTripJson[];
  /** The request's zone: the server and the browser print the same day. */
  timeZone: string;
  tabSeed: Omit<ShoppingTabSeed, 'trips'>;
}) {
  usePendingTrips(initialTrips);
  return (
    <>
      <ShoppingTabs
        current="receipts"
        seed={{ ...tabSeed, trips: initialTrips }}
      />
      <PendingTrips
        initialTrips={initialTrips}
        timeZone={timeZone}
      />
    </>
  );
}
