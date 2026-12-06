'use client';

import PendingTrips from '@/components/shopping/pending-trips';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import { usePendingTrips } from '@/hooks/useShoppingTrips';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';

/**
 * The Receipts tab's body: the tabs and the trips waiting for prices. The
 * server's trips seed the query the tab row counts, so its count follows
 * the list below it.
 */
export default function ReceiptsPageClient({
  initialTrips,
}: {
  initialTrips: PendingTripJson[];
}) {
  usePendingTrips(initialTrips);
  return (
    <>
      <ShoppingTabs current="receipts" />
      <PendingTrips initialTrips={initialTrips} />
    </>
  );
}
