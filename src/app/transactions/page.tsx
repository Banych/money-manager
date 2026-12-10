import SpendingPageClient from '@/components/spending/spending-page-client';
import { INFINITE_TRANSACTIONS_LIMIT } from '@/constants/transactions';
import { getAuthSession } from '@/lib/auth';
import { getAllTransactions, getWeekTotals } from '@/lib/queries/transactions';
import { filtersFromParams, isFiltered } from '@/lib/spending';
import { currentWeek, weekFromParam } from '@/lib/spending-week';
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

  const raw = Object.fromEntries(
    Object.entries(await searchParams).map(([key, value]) => [
      key,
      Array.isArray(value) ? value[0] : value,
    ])
  );
  // A value that does not parse is dropped; the API would answer 400.
  const filters = filtersFromParams(raw);
  const timeZone = await getRequestTimeZone();
  const now = new Date();
  const week = weekFromParam(raw.week, now, timeZone);
  const { householdId } = session.user;

  const [initialPage, initialWeek] = await Promise.all([
    getAllTransactions({
      householdId,
      ...filters,
      page: 1,
      limit: INFINITE_TRANSACTIONS_LIMIT,
      timeZone,
      // The total line shows only while a filter is set.
      withTotals: isFiltered(filters),
    }),
    getWeekTotals({ householdId, ...filters, week, timeZone }),
  ]);

  return (
    <SpendingPageClient
      initialPage={initialPage}
      initialFilters={filters}
      initialWeek={initialWeek}
      currentWeek={currentWeek(now, timeZone)}
      timeZone={timeZone}
      now={now.toISOString()}
    />
  );
}
