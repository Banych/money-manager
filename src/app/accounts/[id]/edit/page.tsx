import type { Metadata } from 'next';
import EditAccountForm from '@/components/accounts/edit-account-form';
import BackButton from '@/components/back-button';
import { getAuthSession } from '@/lib/auth';
import { getAccountForEdit } from '@/lib/queries/accounts';
import { notFound, redirect } from 'next/navigation';
import { FC } from 'react';

export const metadata: Metadata = {
  title: 'Edit account - Money Manager',
};

type EditAccountPageProps = {
  params: Promise<{
    id: string;
  }>;
};

const EditAccountPage: FC<EditAccountPageProps> = async ({ params }) => {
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
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center gap-4">
        <BackButton />
        <div>
          <h1 className="text-2xl font-bold">Edit Account</h1>
          <p className="text-muted-foreground">
            Edit the details of your account below.
          </p>
        </div>
      </div>
      <EditAccountForm
        initialAccount={found.account}
        hasEntries={found.hasEntries}
      />
    </div>
  );
};

export default EditAccountPage;
