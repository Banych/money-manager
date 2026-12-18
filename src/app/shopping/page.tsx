import type { Metadata } from 'next';
import ShoppingPageClient from '@/components/shopping/shopping-page-client';
import { getAuthSession } from '@/lib/auth';
import { authorName } from '@/lib/author';
import { getProductCategories, getShoppingList } from '@/lib/queries/shopping';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Shopping list - Money Manager',
};

export default async function ShoppingPage() {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }

  const [items, categories, pendingTrips, timeZone] = await Promise.all([
    getShoppingList(session.user.householdId),
    getProductCategories(session.user.householdId),
    getPendingTrips(session.user.householdId),
    getRequestTimeZone(),
  ]);

  return (
    <ShoppingPageClient
      userId={session.user.id}
      userName={authorName({
        name: session.user.name ?? null,
        email: session.user.email ?? '',
      })}
      initialItems={items}
      initialCategories={categories}
      initialPendingTrips={pendingTrips}
      timeZone={timeZone}
    />
  );
}
