import EditTransactionForm from '@/components/transactions/edit-transaction-form';
import InterceptedModal from '@/components/ui/intercepted-modal';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { transferIdOf } from '@/lib/transfers/view';
import { notFound, redirect } from 'next/navigation';

type EditTransactionPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function EditTransactionPage({
  params,
}: EditTransactionPageProps) {
  const { id } = await params;

  const session = await getAuthSession();

  if (!session?.user) {
    redirect('/auth/signin');
  }

  const row = await db.transaction.findUnique({
    where: {
      id,
      account: { householdId: session.user.householdId },
    },
    include: {
      transferOut: { select: { id: true } },
      transferIn: { select: { id: true } },
    },
  });

  if (!row) {
    return notFound();
  }
  // A transfer's side is edited only with its other side.
  const { transferOut, transferIn, ...transaction } = row;
  const transferId = transferIdOf({ transferOut, transferIn });
  if (transferId) {
    redirect(`/transfers/${transferId}/edit`);
  }

  return (
    <InterceptedModal
      title="Edit Transaction"
      description="Edit the details of your transaction below"
      maxWidth="md"
    >
      <EditTransactionForm
        initialTransaction={toJsonMoney(transaction)}
        timeZone={await getRequestTimeZone()}
      />
    </InterceptedModal>
  );
}
