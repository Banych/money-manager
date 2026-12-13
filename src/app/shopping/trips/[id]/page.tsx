import type { Metadata } from 'next';
import ReceiptPageClient from '@/components/shopping/receipt-page-client';
import { getAuthSession } from '@/lib/auth';
import { getTripReceipt } from '@/lib/queries/shopping-trips';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { notFound, redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Receipt - Money Manager',
};

export default async function TripReceiptPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }
  const { id } = await params;
  const receipt = await getTripReceipt(session.user.householdId, id);
  if (!receipt) notFound();

  return (
    <ReceiptPageClient
      initialReceipt={receipt}
      timeZone={await getRequestTimeZone()}
    />
  );
}
