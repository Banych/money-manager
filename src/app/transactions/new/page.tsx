import type { Metadata } from 'next';
import TransactionForm from '@/components/transactions/create-transaction-form';
import { getAuthSession } from '@/lib/auth';
import { signInReturningTo } from '@/lib/callback-url';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { parseAmountParam, parseEntryKind } from '@/lib/transaction-entry';
import { redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Add entry - Money Manager',
};

type NewTransactionPageProps = {
  searchParams?: Promise<{
    type?: string;
    accountId?: string;
    /** The account a transfer leaves ("Move money" on the account page). */
    from?: string;
    amount?: string;
  }>;
};

/** The "+" form on its own page; the form draws its title, which follows its toggle. */
export default async function NewTransactionPage({
  searchParams,
}: NewTransactionPageProps) {
  const { type, accountId, from, amount } = (await searchParams) || {};
  const kind = parseEntryKind(type);

  // Opened signed out (the iPhone's "Add expense" shortcut runs in Safari,
  // which keeps its own sign-in): sign in, then come back to the form.
  const session = await getAuthSession();
  if (!session?.user) {
    redirect(
      signInReturningTo(
        kind ? `/transactions/new?type=${kind}` : '/transactions/new'
      )
    );
  }

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <TransactionForm
        defaultType={kind}
        defaultAccountId={accountId ?? from}
        defaultAmount={parseAmountParam(amount)}
        timeZone={await getRequestTimeZone()}
      />
    </div>
  );
}
