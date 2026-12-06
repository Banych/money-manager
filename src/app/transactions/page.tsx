import SpendingPageClient from '@/components/spending/spending-page-client';
import { INFINITE_TRANSACTIONS_LIMIT } from '@/constants/transactions';
import { getAuthSession } from '@/lib/auth';
import { getAllTransactions } from '@/lib/queries/transactions';
import { filtersFromParams } from '@/lib/spending';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Spending - Money Manager',
  description: 'Entries by day',
};

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getAuthSession();

  if (!session?.user) {
    redirect('/auth/signin');
  }

  const raw = await searchParams;
  // A value that does not parse is dropped; the API would answer 400.
  const filters = filtersFromParams(
    Object.fromEntries(
      Object.entries(raw).map(([key, value]) => [
        key,
        Array.isArray(value) ? value[0] : value,
      ])
    )
  );
  const timeZone = await getRequestTimeZone();

  const initialPage = await getAllTransactions({
    householdId: session.user.householdId,
    ...filters,
    page: 1,
    limit: INFINITE_TRANSACTIONS_LIMIT,
    timeZone,
  });

  return (
    <SpendingPageClient
      initialPage={initialPage}
      initialFilters={filters}
      timeZone={timeZone}
      now={new Date().toISOString()}
    />
  );
}
