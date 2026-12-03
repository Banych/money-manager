import EditAccountForm from '@/components/accounts/edit-account-form';
import InterceptedModal from '@/components/ui/intercepted-modal';
import { getAuthSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { toJsonMoney } from '@/lib/money';
import { notFound, redirect } from 'next/navigation';

type EditAccountPageProps = {
  params: Promise<{
    id: string;
  }>;
};

export default async function EditAccountPage({
  params,
}: EditAccountPageProps) {
  const { id } = await params;

  const session = await getAuthSession();

  if (!session?.user) {
    redirect('/auth/signin');
  }

  const account = await db.financialAccount.findUnique({
    where: {
      id,
      householdId: session.user.householdId,
    },
  });

  if (!account) {
    return notFound();
  }

  return (
    <InterceptedModal
      title="Edit Account"
      description="Update your account details below."
    >
      <EditAccountForm initialAccount={toJsonMoney(account)} />
    </InterceptedModal>
  );
}
