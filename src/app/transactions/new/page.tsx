import type { Metadata } from 'next';
import BackButton from '@/components/back-button';
import TransactionForm from '@/components/transactions/create-transaction-form';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { parseAmountParam, parseEntryKind } from '@/lib/transaction-entry';
import {
  getTransactionPageDescription,
  getTransactionPageTitle,
} from '@/lib/utils';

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

export default async function NewTransactionPage({
  searchParams,
}: NewTransactionPageProps) {
  const { type, accountId, from, amount } = (await searchParams) || {};
  const kind = parseEntryKind(type);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center gap-4">
        <BackButton />
        <div>
          <h1 className="text-2xl font-bold">
            {getTransactionPageTitle(kind)}
          </h1>
          <p className="text-muted-foreground">
            {getTransactionPageDescription(kind)}
          </p>
        </div>
      </div>

      <TransactionForm
        defaultType={kind}
        defaultAccountId={accountId ?? from}
        defaultAmount={parseAmountParam(amount)}
        timeZone={await getRequestTimeZone()}
      />
    </div>
  );
}
