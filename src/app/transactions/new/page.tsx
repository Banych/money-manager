import type { Metadata } from 'next';
import TransactionForm from '@/components/transactions/create-transaction-form';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { parseAmountParam, parseEntryKind } from '@/lib/transaction-entry';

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
