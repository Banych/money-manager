import CurrencyTiles from '@/components/home/currency-tiles';
import HomeHero from '@/components/home/home-hero';
import LatestEntries from '@/components/home/latest-entries';
import RefreshOnChange from '@/components/home/refresh-on-change';
import ShoppingCard from '@/components/home/shopping-card';
import { PendingRegion } from '@/components/pending-link';
import { getAuthSession } from '@/lib/auth';
import {
  categoryBarSegments,
  heroComparison,
  pickHeroCurrency,
  spendingCurrencies,
} from '@/lib/home';
import { getShoppingCardRows } from '@/lib/queries/shopping';
import {
  getAllTransactions,
  getBalanceTotals,
  getCategoryTotals,
  getTransactionTotals,
} from '@/lib/queries/transactions';
import { summarizeShoppingCard } from '@/lib/shopping/home-card';
import { sameDayLastMonth, zonedMonth } from '@/lib/time-zone';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { Metadata } from 'next';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Home - Money Manager',
  description: 'This month at a glance',
};

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ currency?: string }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/');
  }
  const { householdId } = session.user;
  const { currency: requested } = await searchParams;

  const timeZone = await getRequestTimeZone();
  const now = new Date();
  const month = zonedMonth(now, timeZone);
  const lastMonth = sameDayLastMonth(now, timeZone);

  const [monthTotals, lastMonthTotals, balances, latest, shoppingRows] =
    await Promise.all([
      getCategoryTotals({ householdId, from: month.from, to: month.to }),
      getTransactionTotals({
        householdId,
        from: lastMonth.from,
        to: lastMonth.to,
      }),
      getBalanceTotals(householdId),
      getAllTransactions({ householdId, limit: 3, excludeTransfers: true }),
      getShoppingCardRows(householdId),
    ]);

  const currencies = spendingCurrencies(monthTotals);
  const currency = pickHeroCurrency(
    currencies,
    requested,
    balances[0]?.currency
  );
  const thisMonth = monthTotals.find((t) => t.currency === currency);
  const spent = thisMonth?.expenses.total ?? 0;
  const lastSpent =
    lastMonthTotals.currencies.find((t) => t.currency === currency)?.expenses ??
    0;

  return (
    <div className="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <RefreshOnChange />
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        <h1 className="sr-only">Home</h1>
        {/* The currency chips change only the hero. */}
        <PendingRegion>
          <HomeHero
            monthLabel={month.label}
            currency={currency}
            spent={spent}
            currencies={currencies}
            segments={categoryBarSegments(thisMonth?.expenses.categories ?? [])}
            comparison={heroComparison({
              thisMonth: spent,
              lastMonth: lastSpent,
              lastLabel: lastMonth.label,
              currency: currency ?? 'EUR',
            })}
          />
        </PendingRegion>
        <CurrencyTiles balances={balances} />
        <ShoppingCard {...summarizeShoppingCard(shoppingRows)} />
        <LatestEntries
          entries={latest.data}
          now={now}
          timeZone={timeZone}
        />
      </div>
    </div>
  );
}
