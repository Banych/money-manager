import type { Metadata } from 'next';
import EditAccountForm from '@/components/accounts/edit-account-form';
import FormPageHeader from '@/components/form-page-header';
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
      <FormPageHeader title="Edit account" />
      <EditAccountForm
        initialAccount={found.account}
        hasEntries={found.hasEntries}
      />
    </div>
  );
};

export default EditAccountPage;
