import AddAccountForm from '@/components/accounts/add-account-form';
import FormPageHeader from '@/components/form-page-header';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Add Account - Money Manager',
  description: 'Add a new financial account',
};

export const dynamic = 'force-static';

export default function NewAccountPage() {
  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <FormPageHeader title="New account" />
      <AddAccountForm />
    </div>
  );
}
