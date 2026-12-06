'use client';

import { usePendingTrips } from '@/hooks/useShoppingTrips';
import { formatShort } from '@/lib/date';
import { formatMoney } from '@/lib/format-money';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import { ChevronRight, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

/** How many waiting receipts show before "Show all". */
export const PENDING_TRIPS_SHOWN = 5;

/** "Receipts to enter": trips with at least one unpriced line. */
export default function PendingTrips({
  initialTrips,
}: {
  initialTrips: PendingTripJson[];
}) {
  const { data: trips = [] } = usePendingTrips(initialTrips);
  const [showAll, setShowAll] = useState(false);
  if (trips.length === 0) {
    return (
      <p className="text-muted-foreground mt-6">
        No receipts waiting. Finish a trip on the list, and its prices can be
        entered here.
      </p>
    );
  }
  const shown = showAll ? trips : trips.slice(0, PENDING_TRIPS_SHOWN);

  return (
    <section
      aria-labelledby="pending-trips"
      className="mt-6"
    >
      <h2
        id="pending-trips"
        className="text-muted-foreground mb-2 text-sm font-semibold tracking-wide uppercase"
      >
        Receipts to enter
      </h2>
      <ul className="bg-card divide-y rounded-2xl border">
        {shown.map((trip) => (
          <li key={trip.id}>
            <Link
              href={`/shopping/trips/${trip.id}`}
              className="flex min-h-14 items-center gap-3 px-3 py-2"
            >
              <ReceiptText className="text-muted-foreground h-5 w-5 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="text-foreground block truncate font-medium">
                  {trip.shopName}
                </span>
                <span className="text-muted-foreground text-sm">
                  {formatShort(trip.createdAt)} · {trip.lineCount}{' '}
                  {trip.lineCount === 1 ? 'item' : 'items'}
                </span>
              </span>
              <span className="text-foreground text-sm">
                {trip.amount !== null && trip.currency
                  ? formatMoney(trip.amount, trip.currency)
                  : 'payment deleted'}
              </span>
              <ChevronRight className="text-muted-foreground h-4 w-4" />
            </Link>
          </li>
        ))}
      </ul>
      {trips.length > PENDING_TRIPS_SHOWN && (
        <button
          type="button"
          className="text-muted-foreground mt-1 flex min-h-11 items-center text-sm"
          aria-expanded={showAll}
          onClick={() => setShowAll((open) => !open)}
        >
          {showAll ? 'Show fewer' : `Show all (${trips.length})`}
        </button>
      )}
    </section>
  );
}
