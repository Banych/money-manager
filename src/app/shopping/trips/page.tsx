import ReceiptsPageClient from '@/components/shopping/receipts-page-client';
import { getAuthSession } from '@/lib/auth';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { redirect } from 'next/navigation';

/** The Receipts tab: finished trips still waiting for their prices. */
export default async function ReceiptsPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const trips = await getPendingTrips(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <h1 className="mb-3 text-3xl font-extrabold [font-stretch:75%]">
        Receipts
      </h1>
      <ReceiptsPageClient initialTrips={trips} />
    </div>
  );
}
