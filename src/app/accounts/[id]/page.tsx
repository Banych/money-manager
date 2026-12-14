import AccountEntries from '@/components/accounts/account-entries';
import AccountSummary from '@/components/accounts/account-summary';
import BalanceCheck from '@/components/accounts/balance-check';
import DeleteAccountButton from '@/components/accounts/delete-account-button';
import BackLink from '@/components/back-link';
import RefreshOnChange from '@/components/home/refresh-on-change';
import { Button } from '@/components/ui/button';
import { ACCOUNT_ENTRIES_LIMIT } from '@/constants/transactions';
import { lastDayEnds, lastEntryLabel } from '@/lib/accounts-view';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { formatSignedMoney } from '@/lib/format-money';
import {
  getAccountEntryCount,
  getAccountMonthTotals,
  getAccountOverview,
} from '@/lib/queries/accounts';
import { getAccountChecks } from '@/lib/queries/account-checks';
import { getAllTransactions } from '@/lib/queries/transactions';
import { zonedMonth } from '@/lib/time-zone';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { cn } from '@/lib/utils';
import { Metadata } from 'next';
import { ArrowLeftRight } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';

type AccountPageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({
  params,
}: AccountPageProps): Promise<Metadata> {
  const { id } = await params;

  try {
    const session = await getAuthSession();
    if (!session?.user) {
      return { title: 'Account Details - Money Manager' };
    }

    const account = await db.financialAccount.findUnique({
      where: {
        id,
        householdId: session.user.householdId,
      },
    });

    return {
      title: account
        ? `${account.name} - Money Manager`
        : 'Account Not Found - Money Manager',
      description: account
        ? `View details and transactions for ${account.name}`
        : 'Account not found',
    };
  } catch {
    return { title: 'Account Details - Money Manager' };
  }
}

/**
 * One account: its balance and line, the bank check, this month, and its
 * entries by day.
 */
export default async function AccountPage({ params }: AccountPageProps) {
  const { id } = await params;

  const session = await getAuthSession();
  if (!session?.user) {
    notFound();
  }
  const { householdId } = session.user;
  const timeZone = await getRequestTimeZone();
  const now = new Date();
  const month = zonedMonth(now, timeZone);

  const [account, totals, initialPage, checks, entryCount] = await Promise.all([
    getAccountOverview(householdId, id, lastDayEnds(now, timeZone)),
    getAccountMonthTotals({
      householdId,
      accountId: id,
      from: month.from,
      to: month.to,
    }),
    getAllTransactions({
      householdId,
      accountId: id,
      timeZone,
      limit: ACCOUNT_ENTRIES_LIMIT,
    }),
    getAccountChecks(householdId, id),
    getAccountEntryCount(householdId, id),
  ]);
  if (!account || !checks) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <RefreshOnChange page={`/accounts/${account.id}`} />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink
          label="Accounts"
          href="/accounts"
        />

        <AccountSummary
          account={account}
          lastEntry={lastEntryLabel(account.lastEntry, now, timeZone)}
        />

        <BalanceCheck
          accountId={account.id}
          balance={account.balance}
          checks={checks}
          timeZone={timeZone}
          now={now.toISOString()}
        />

        <section
          aria-labelledby="this-month"
          className="rounded-2xl bg-card p-4 text-card-foreground"
        >
          <h2
            id="this-month"
            className="text-sm text-muted-foreground"
          >
            {month.label}
          </h2>
          <dl className="mt-2 grid grid-cols-2 gap-3">
            <div>
              <dt className="text-xs text-muted-foreground">Money in</dt>
              <dd
                className={cn(
                  'text-xl font-bold',
                  totals.income > 0 && 'text-income'
                )}
              >
                {formatSignedMoney(totals.income, account.currency, 'in')}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Money out</dt>
              <dd className="text-xl font-bold">
                {formatSignedMoney(totals.expenses, account.currency, 'out')}
              </dd>
            </div>
          </dl>
        </section>

        <AccountEntries
          accountId={account.id}
          initialPage={initialPage}
          timeZone={timeZone}
          now={now.toISOString()}
        />

        {/* Move money is the page's one strong action; delete sits apart. */}
        <div className="flex flex-col gap-3 pt-2">
          <Button
            asChild
            className="min-h-11 w-full"
          >
            <Link href={`/transactions/new?type=TRANSFER&from=${account.id}`}>
              <ArrowLeftRight className="size-4" />
              Move money
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="min-h-11 w-full"
          >
            <Link href={`/accounts/${account.id}/edit`}>Edit account</Link>
          </Button>
          <DeleteAccountButton
            accountId={account.id}
            accountName={account.name}
            entryCount={entryCount}
            className="mt-3"
          />
        </div>
      </div>
    </div>
  );
}
