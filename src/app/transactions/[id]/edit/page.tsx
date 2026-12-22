import type { Metadata } from 'next';
import FormPageHeader from '@/components/form-page-header';
import EditTransactionForm from '@/components/transactions/edit-transaction-form';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { transferIdOf } from '@/lib/transfers/view';
import { notFound, redirect } from 'next/navigation';
import { FC } from 'react';

export const metadata: Metadata = {
  title: 'Edit entry - Money Manager',
};

type EditTransactionPageProps = {
  params: Promise<{
    id: string;
  }>;
};

const EditTransactionPage: FC<EditTransactionPageProps> = async ({
  params,
}) => {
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
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <FormPageHeader title="Edit entry" />
      <EditTransactionForm
        initialTransaction={toJsonMoney(transaction)}
        timeZone={await getRequestTimeZone()}
      />
    </div>
  );
};

export default EditTransactionPage;
