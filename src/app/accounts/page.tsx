import AccountRow from '@/components/accounts/account-row';
import RefreshOnChange from '@/components/home/refresh-on-change';
import {
  groupByCurrency,
  lastDayEnds,
  lastEntryLabel,
} from '@/lib/accounts-view';
import { checkStatus } from '@/lib/accounts/balance-check';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format-money';
import { getLatestChecks } from '@/lib/queries/account-checks';
import { getAccountsOverview } from '@/lib/queries/accounts';
import { getBalanceTotals } from '@/lib/queries/transactions';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { Plus } from 'lucide-react';
import { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Accounts - Money Manager',
  description: 'How much is in each account',
};

export default async function AccountsPage() {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }
  const { householdId } = session.user;
  const timeZone = await getRequestTimeZone();
  const now = new Date();

  const [accounts, balances, checks] = await Promise.all([
    getAccountsOverview(householdId, lastDayEnds(now, timeZone)),
    getBalanceTotals(householdId),
    getLatestChecks(householdId),
  ]);
  const groups = groupByCurrency(accounts, balances);

  return (
    <div className="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <RefreshOnChange page="/accounts" />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <PageHeading>Accounts</PageHeading>

        {groups.length === 0 && (
          <p className="text-muted-foreground">
            No accounts yet. Add the first one to start logging entries.
          </p>
        )}

        {groups.map((group) => (
          <section
            key={group.currency}
            aria-labelledby={`currency-${group.currency}`}
            className="flex flex-col gap-2"
          >
            <div className="flex items-baseline justify-between px-1">
              <h2
                id={`currency-${group.currency}`}
                className="text-sm text-muted-foreground"
              >
                {group.currency}
              </h2>
              <span className="font-bold">
                {formatMoney(group.total, group.currency)}
              </span>
            </div>
            <ul className="rounded-2xl bg-card p-2 text-card-foreground">
              {group.accounts.map((account) => (
                <li key={account.id}>
                  <AccountRow
                    id={account.id}
                    name={account.name}
                    currency={account.currency}
                    balance={account.balance}
                    line={account.line}
                    lastEntry={lastEntryLabel(account.lastEntry, now, timeZone)}
                    check={checkStatus(
                      checks.get(account.id) ?? null,
                      now,
                      timeZone
                    )}
                  />
                </li>
              ))}
            </ul>
          </section>
        ))}

        <Link
          href="/accounts/new"
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-border font-semibold text-link"
        >
          <Plus
            aria-hidden
            className="size-4"
          />
          Add account
        </Link>
      </div>
    </div>
  );
}
