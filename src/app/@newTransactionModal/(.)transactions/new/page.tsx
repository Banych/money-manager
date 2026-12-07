import TransactionForm from '@/components/transactions/create-transaction-form';
import InterceptedModal from '@/components/ui/intercepted-modal';
import { TransactionType } from '@/generated/prisma';
import {
  getTransactionPageDescription,
  getTransactionPageTitle,
} from '@/lib/utils';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { parseAmountParam } from '@/lib/transaction-entry';

type NewTransactionPageProps = {
  searchParams?: Promise<{
    type?: TransactionType;
    accountId?: string;
    amount?: string;
  }>;
};

export default async function InterceptedNewTransactionPage({
  searchParams,
}: NewTransactionPageProps) {
  const { type, accountId, amount } = (await searchParams) || {};

  const title = getTransactionPageTitle(type);
  const description = getTransactionPageDescription(type);

  return (
    <InterceptedModal
      title={title}
      description={description}
      maxWidth="md"
    >
      <TransactionForm
        defaultAccountId={accountId}
        defaultAmount={parseAmountParam(amount)}
        defaultType={type}
        timeZone={await getRequestTimeZone()}
      />
    </InterceptedModal>
  );
}
