'use client';

import PendingTrips from '@/components/shopping/pending-trips';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import { usePendingTrips } from '@/hooks/useShoppingTrips';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';

/**
 * The Receipts tab's body: the tabs and the trips waiting for prices, both
 * from the same refreshed query, so the tab's count follows the list.
 */
export default function ReceiptsPageClient({
  initialTrips,
}: {
  initialTrips: PendingTripJson[];
}) {
  const { data: trips = [] } = usePendingTrips(initialTrips);
  return (
    <>
      <ShoppingTabs
        current="receipts"
        receiptCount={trips.length}
      />
      <PendingTrips initialTrips={initialTrips} />
    </>
  );
}
