import type { Metadata } from 'next';
import CategoryList from '@/components/reports/category-list';
import ReportHero from '@/components/reports/report-hero';
import TrendChart from '@/components/reports/trend-chart';
import { PendingLink, PendingRegion } from '@/components/pending-link';
import { TransactionType } from '@/generated/prisma';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format-money';
import { categoryBarSegments } from '@/lib/home';
import { monthsEndingWith, parseMonth } from '@/lib/month';
import { getCategoryTotals } from '@/lib/queries/transactions';
import {
  categoryRows,
  heroFooter,
  reportCurrencies,
  reportHref,
  trendColumns,
} from '@/lib/report';
import { reportListHref } from '@/lib/report-link';
import { sameDayLastMonth } from '@/lib/time-zone';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { redirect } from 'next/navigation';

interface ReportPageProps {
  searchParams: Promise<{ month?: string; currency?: string }>;
}

export const metadata: Metadata = {
  title: 'Report - Money Manager',
};

/**
 * The month at a glance in one currency (never summed across currencies):
 * what went out by category against last time (the month in progress
 * against last month by the same day), income and what is left, and the six
 * months up to it. Months are the phone's (`tz` cookie). Each named
 * category links to the Spending list whose sum it equals.
 */
export default async function ReportPage({ searchParams }: ReportPageProps) {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }
  const { householdId } = session.user;
  const { month: monthParam, currency: requested } = await searchParams;

  const timeZone = await getRequestTimeZone();
  const now = new Date();
  const month = parseMonth(monthParam, now, timeZone);
  const months = monthsEndingWith(month, 6, now, timeZone);
  const sameDay = month.current ? sameDayLastMonth(now, timeZone) : null;

  const [trend, sameDayTotals] = await Promise.all([
    Promise.all(
      months.map((m) =>
        getCategoryTotals({ householdId, from: m.from, to: m.to })
      )
    ),
    sameDay
      ? getCategoryTotals({ householdId, from: sameDay.from, to: sameDay.to })
      : null,
  ]);
  const monthTotals = trend[trend.length - 1];
  const previousTotals = sameDayTotals ?? trend[trend.length - 2];

  const currencies = reportCurrencies(monthTotals);
  const known = reportCurrencies(trend.flat());
  const currency =
    requested && known.includes(requested)
      ? requested
      : (currencies[0] ?? known[0] ?? null);
  const totals = monthTotals.find((t) => t.currency === currency);
  const previous = previousTotals.find((t) => t.currency === currency);
  const previousMonth = months[months.length - 2];
  const comparedWith = sameDay
    ? `Against ${sameDay.label} by today`
    : `Against ${previousMonth.label.split(' ')[0]}`;
  const chips = [...new Set([...currencies, ...(currency ? [currency] : [])])];
  const neighbour = (key: string) => {
    const m = parseMonth(key, now, timeZone);
    return { key: m.key, label: m.shortLabel };
  };

  return (
    <PendingRegion className="container mx-auto flex max-w-2xl flex-col gap-3 px-4 py-4 md:py-8">
      {chips.length > 1 && (
        <nav
          aria-label="Currency"
          className="flex flex-wrap gap-2"
        >
          {chips.map((code) => (
            <PendingLink
              key={code}
              href={reportHref(month.key, code)}
              aria-current={code === currency ? 'true' : undefined}
              className={cn(
                'flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-ring',
                code === currency
                  ? 'border-foreground bg-foreground text-background'
                  : 'bg-card'
              )}
            >
              {code}
            </PendingLink>
          ))}
        </nav>
      )}

      <ReportHero
        monthKey={month.key}
        label={month.label}
        previous={month.hasPrevious ? neighbour(month.previous) : null}
        next={month.hasNext ? neighbour(month.next) : null}
        currency={currency}
        hasEntries={Boolean(totals)}
        spent={totals?.expenses.total ?? 0}
        segments={categoryBarSegments(totals?.expenses.categories ?? [])}
        footer={
          totals && currency
            ? heroFooter(totals.income.total, totals.net, currency)
            : null
        }
      />

      {totals && currency && totals.expenses.categories.length > 0 && (
        <CategoryList
          title="Expenses"
          caption={comparedWith}
          rows={categoryRows(
            totals.expenses.categories,
            previous?.expenses.categories ?? []
          )}
          currency={currency}
          from={month.from}
          to={month.to}
        />
      )}

      {totals && currency && totals.income.categories.length > 0 && (
        <section aria-labelledby="report-income">
          <h2
            id="report-income"
            className="mb-2 px-1 text-sm font-bold"
          >
            Income
          </h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {totals.income.categories.map(({ category, total }) => (
              <li key={category ?? 'none'}>
                {/* "No category" opens the list of entries without one. */}
                <Link
                  href={reportListHref({
                    from: month.from,
                    to: month.to,
                    type: TransactionType.INCOME,
                    category,
                    currency,
                  })}
                  className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  {category ? (
                    <span className="truncate font-semibold">{category}</span>
                  ) : (
                    <span className="truncate text-muted-foreground">
                      No category
                    </span>
                  )}
                  <span className="font-semibold text-income">
                    {formatMoney(total, currency)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {currency && (
        <TrendChart
          currency={currency}
          columns={trendColumns(
            months.map((m, i) => {
              const expenses = trend[i].find(
                (t) => t.currency === currency
              )?.expenses;
              return {
                key: m.key,
                label: m.shortLabel,
                total: expenses?.total ?? 0,
                categories: expenses?.categories ?? [],
              };
            }),
            month.key
          )}
        />
      )}
    </PendingRegion>
  );
}
