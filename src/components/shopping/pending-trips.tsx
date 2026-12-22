'use client';

import { usePendingTrips } from '@/hooks/useShoppingTrips';
import { formatShort } from '@/lib/date';
import { formatMoney } from '@/lib/format-money';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import { pendingTripsToggle } from '@/lib/shopping/receipt-form';
import { ChevronRight, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

/** How many waiting receipts show before "Show all". */
export const PENDING_TRIPS_SHOWN = 5;

/** "Prices to add": trips with at least one unpriced line. */
export default function PendingTrips({
  initialTrips,
  timeZone,
}: {
  initialTrips: PendingTripJson[];
  /** The request's zone: the server and the browser print the same day. */
  timeZone: string;
}) {
  const { data: trips = [] } = usePendingTrips(initialTrips);
  const [showAll, setShowAll] = useState(false);
  if (trips.length === 0) {
    return (
      <p className="mt-6 text-muted-foreground">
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
        className="mb-2 text-sm font-bold"
      >
        Prices to add
      </h2>
      <ul className="divide-y rounded-2xl bg-card">
        {shown.map((trip) => (
          <li key={trip.id}>
            <Link
              href={`/shopping/trips/${trip.id}`}
              className="flex min-h-14 items-center gap-3 px-3 py-2"
            >
              <ReceiptText className="h-5 w-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">
                  {trip.shopName}
                </span>
                <span className="text-sm text-muted-foreground">
                  {formatShort(trip.createdAt, timeZone)} · {trip.lineCount}{' '}
                  {trip.lineCount === 1 ? 'item' : 'items'}
                </span>
              </span>
              {trip.amount !== null && trip.currency ? (
                <span className="text-sm font-semibold text-foreground">
                  {formatMoney(trip.amount, trip.currency)}
                </span>
              ) : (
                <span className="text-sm text-muted-foreground">
                  Payment deleted
                </span>
              )}
              <ChevronRight className="h-4 w-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
      {trips.length > PENDING_TRIPS_SHOWN && (
        <button
          type="button"
          className="mt-1 flex min-h-11 items-center text-sm font-semibold text-link"
          aria-expanded={showAll}
          onClick={() => setShowAll((open) => !open)}
        >
          {pendingTripsToggle(showAll, trips.length)}
        </button>
      )}
    </section>
  );
}
