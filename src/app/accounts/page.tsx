import AccountRow from '@/components/accounts/account-row';
import RefreshOnChange from '@/components/home/refresh-on-change';
import {
  groupByCurrency,
  lastDayEnds,
  lastEntryLabel,
} from '@/lib/accounts-view';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format-money';
import { getAccountsOverview } from '@/lib/queries/accounts';
import { getBalanceTotals } from '@/lib/queries/transactions';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { Plus } from 'lucide-react';
import { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';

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

  const [accounts, balances] = await Promise.all([
    getAccountsOverview(householdId, lastDayEnds(now, timeZone)),
    getBalanceTotals(householdId),
  ]);
  const groups = groupByCurrency(accounts, balances);

  return (
    <div className="bg-background min-h-screen px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <RefreshOnChange page="/accounts" />
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <h1 className="text-3xl font-extrabold [font-stretch:75%]">Accounts</h1>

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
                className="text-muted-foreground text-sm"
              >
                {group.currency}
              </h2>
              <span className="font-bold">
                {formatMoney(group.total, group.currency)}
              </span>
            </div>
            <ul className="bg-card text-card-foreground rounded-2xl p-2">
              {group.accounts.map((account) => (
                <li key={account.id}>
                  <AccountRow
                    id={account.id}
                    name={account.name}
                    currency={account.currency}
                    balance={account.balance}
                    line={account.line}
                    lastEntry={lastEntryLabel(
                      account.lastActivity,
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
          className="text-primary border-border flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-dashed font-semibold"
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
