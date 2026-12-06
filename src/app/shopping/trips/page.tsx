import ReceiptsPageClient from '@/components/shopping/receipts-page-client';
import { getAuthSession } from '@/lib/auth';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

/** The Receipts tab: finished trips still waiting for their prices. */
export default async function ReceiptsPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const trips = await getPendingTrips(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <PageHeading className="mb-3">Receipts</PageHeading>
      <ReceiptsPageClient initialTrips={trips} />
    </div>
  );
}
