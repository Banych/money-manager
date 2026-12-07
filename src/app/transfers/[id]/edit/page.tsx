import BackLink from '@/components/back-link';
import EditTransferForm from '@/components/transfers/edit-transfer-form';
import { getAuthSession } from '@/lib/auth';
import { getTransfer } from '@/lib/queries/transfers';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

export const metadata: Metadata = {
  title: 'Edit transfer - Money Manager',
};

/** A transfer's edit page (plain, no modal): amounts, date, note. */
export default async function EditTransferPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }
  const [transfer, timeZone] = await Promise.all([
    getTransfer(id, session.user.householdId),
    getRequestTimeZone(),
  ]);
  if (!transfer) {
    notFound();
  }
  const from = transfer.out?.accountName ?? 'a deleted account';
  const to = transfer.in?.accountName ?? 'a deleted account';

  return (
    <div className="bg-background min-h-screen px-4 py-4 sm:px-6 md:py-8 lg:px-8">
      <div className="mx-auto flex max-w-2xl flex-col gap-4">
        <BackLink
          label="Back"
          href="/transactions"
          back
        />
        <div>
          <h1 className="text-3xl font-extrabold [font-stretch:75%]">
            Edit transfer
          </h1>
          <p className="text-muted-foreground text-sm">
            From {from} to {to}. The accounts stay as they are.
          </p>
        </div>
        <div className="bg-card text-card-foreground rounded-2xl p-4">
          <EditTransferForm
            transfer={transfer}
            timeZone={timeZone}
          />
        </div>
      </div>
    </div>
  );
}
