import TransactionForm from '@/components/transactions/create-transaction-form';
import InterceptedModal from '@/components/ui/intercepted-modal';
import {
  getTransactionPageDescription,
  getTransactionPageTitle,
} from '@/lib/utils';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { parseAmountParam, parseEntryKind } from '@/lib/transaction-entry';

type NewTransactionPageProps = {
  searchParams?: Promise<{
    type?: string;
    accountId?: string;
    /** The account a transfer leaves ("Move money" on the account page). */
    from?: string;
    amount?: string;
  }>;
};

export default async function InterceptedNewTransactionPage({
  searchParams,
}: NewTransactionPageProps) {
  const { type, accountId, from, amount } = (await searchParams) || {};
  const kind = parseEntryKind(type);

  return (
    <InterceptedModal
      title={getTransactionPageTitle(kind)}
      description={getTransactionPageDescription(kind)}
      maxWidth="md"
    >
      <TransactionForm
        defaultAccountId={accountId ?? from}
        defaultAmount={parseAmountParam(amount)}
        defaultType={kind}
        timeZone={await getRequestTimeZone()}
      />
    </InterceptedModal>
  );
}
