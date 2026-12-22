import type { Metadata } from 'next';
import ReceiptsPageClient from '@/components/shopping/receipts-page-client';
import { getAuthSession } from '@/lib/auth';
import { getShoppingList } from '@/lib/queries/shopping';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Receipts - Money Manager',
};

/** The Receipts tab: finished trips still waiting for their prices. */
export default async function ReceiptsPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { householdId } = session.user;
  const [trips, items, timeZone] = await Promise.all([
    getPendingTrips(householdId),
    getShoppingList(householdId),
    getRequestTimeZone(),
  ]);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <PageHeading className="mb-3">Receipts</PageHeading>
      <ReceiptsPageClient
        initialTrips={trips}
        timeZone={timeZone}
        tabSeed={{
          items,
          user: { id: session.user.id, name: session.user.name ?? null },
        }}
      />
    </div>
  );
}
