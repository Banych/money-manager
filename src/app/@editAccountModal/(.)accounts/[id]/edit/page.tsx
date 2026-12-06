import EditAccountForm from '@/components/accounts/edit-account-form';
import InterceptedModal from '@/components/ui/intercepted-modal';
import { getAuthSession } from '@/lib/auth';
import { getAccountForEdit } from '@/lib/queries/accounts';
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

  const found = await getAccountForEdit(id, session.user.householdId);

  if (!found) {
    return notFound();
  }

  return (
    <InterceptedModal
      title="Edit Account"
      description="Update your account details below."
    >
      <EditAccountForm
        initialAccount={found.account}
        hasEntries={found.hasEntries}
      />
    </InterceptedModal>
  );
}
