import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { TransactionType } from '@/generated/prisma';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format-money';
import { parseMonth } from '@/lib/month';
import { getCategoryTotals } from '@/lib/queries/transactions';
import type { CategoryTotal } from '@/lib/transactions/totals';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';

interface ReportPageProps {
  searchParams: Promise<{ month?: string }>;
}

/**
 * The month's expenses and income by category, one block per currency
 * (never summed across currencies). Each named category links to the
 * transaction list with the same month, type and category, whose sum it
 * equals.
 */
export default async function ReportPage({ searchParams }: ReportPageProps) {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }

  const month = parseMonth((await searchParams).month);
  const currencies = await getCategoryTotals({
    householdId: session.user.householdId,
    from: month.from,
    to: month.to,
  });

  const listHref = (type: TransactionType, category: string) =>
    `/transactions?${new URLSearchParams({
      type,
      category,
      from: month.from.toISOString(),
      to: month.to.toISOString(),
    })}`;

  const Side = ({
    title,
    type,
    currency,
    total,
    categories,
  }: {
    title: string;
    type: TransactionType;
    currency: string;
    total: number;
    categories: CategoryTotal[];
  }) => (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h3 className="font-semibold">{title}</h3>
        <span
          className={
            type === TransactionType.INCOME
              ? 'font-bold text-green-600'
              : 'font-bold text-red-600'
          }
        >
          {formatMoney(total, currency)}
        </span>
      </div>
      {categories.length === 0 ? (
        <p className="text-muted-foreground text-sm">None this month</p>
      ) : (
        <ul className="divide-y">
          {categories.map(({ category, total: amount, count }) => (
            <li
              key={category ?? ''}
              className="flex min-h-11 items-center justify-between gap-3 text-sm"
            >
              {category ? (
                <Link
                  href={listHref(type, category)}
                  className="truncate hover:underline"
                >
                  {category}
                </Link>
              ) : (
                <span className="text-muted-foreground truncate">
                  No category
                </span>
              )}
              <span className="flex-shrink-0 tabular-nums">
                <span className="text-muted-foreground mr-2 text-xs">
                  {count}×
                </span>
                {formatMoney(amount, currency)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <div className="container mx-auto max-w-4xl space-y-6 px-4 py-6">
      <div className="flex items-center justify-between gap-2">
        <Button
          asChild
          variant="outline"
          size="icon"
          className="h-11 w-11"
        >
          <Link
            href={`/reports?month=${month.previous}`}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-5 w-5" />
          </Link>
        </Button>
        <h1 className="text-center text-xl font-bold sm:text-2xl">
          {month.label}
        </h1>
        <Button
          asChild
          variant="outline"
          size="icon"
          className="h-11 w-11"
        >
          <Link
            href={`/reports?month=${month.next}`}
            aria-label="Next month"
          >
            <ChevronRight className="h-5 w-5" />
          </Link>
        </Button>
      </div>

      {currencies.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center">
            No transactions in {month.label}.
          </CardContent>
        </Card>
      ) : (
        currencies.map(({ currency, income, expenses }) => (
          <Card key={currency}>
            <CardHeader>
              <CardTitle>{currency}</CardTitle>
              <CardDescription>
                Net{' '}
                {formatMoney(
                  Math.round((income.total - expenses.total) * 100) / 100,
                  currency
                )}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-6 md:grid-cols-2">
              <Side
                title="Expenses"
                type={TransactionType.EXPENSE}
                currency={currency}
                total={expenses.total}
                categories={expenses.categories}
              />
              <Side
                title="Income"
                type={TransactionType.INCOME}
                currency={currency}
                total={income.total}
                categories={income.categories}
              />
            </CardContent>
          </Card>
        ))
      )}
    </div>
  );
}
