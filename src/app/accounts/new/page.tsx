import AddAccountForm from '@/components/accounts/add-account-form';
import BackButton from '@/components/back-button';
import { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Add Account - Money Manager',
  description: 'Add a new financial account',
};

export const dynamic = 'force-static';

export default function NewAccountPage() {
  return (
    <div className="container mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center gap-4">
        <BackButton />
        <div>
          <h1 className="text-2xl font-bold">Add Account</h1>
          <p className="text-muted-foreground">
            Create a new account to track your finances.
          </p>
        </div>
      </div>
      <AddAccountForm />
    </div>
  );
}
