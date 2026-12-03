import TransactionsPageClient from '@/components/transactions/transactions-page-client';
import { INFINITE_TRANSACTIONS_LIMIT } from '@/constants/transactions';
import { TransactionType } from '@/generated/prisma';
import { getAuthSession } from '@/lib/auth';
import { getAllTransactions } from '@/lib/queries/transactions';
import { transactionQuerySchema } from '@/lib/validators/transaction.query.validator';
import { redirect } from 'next/navigation';

interface TransactionsPageProps {
  searchParams: Promise<{
    page?: string;
    limit?: string;
    type?: TransactionType;
    category?: string;
    currency?: string;
    from?: string;
    to?: string;
    search?: string;
  }>;
}

export default async function TransactionsPage({
  searchParams,
}: TransactionsPageProps) {
  const session = await getAuthSession();

  if (!session?.user) {
    redirect('/auth/signin');
  }

  const params = await searchParams;

  // Parse search params with defaults
  const page = 1; // Always start at page 1 for initial load
  const limit = INFINITE_TRANSACTIONS_LIMIT;
  const type = params.type;
  const category = params.category;
  // An empty or overlong currency is dropped here; the API answers 400.
  const currency = transactionQuerySchema.shape.currency.safeParse(
    params.currency
  ).data;
  const from = params.from ? new Date(params.from) : undefined;
  const to = params.to ? new Date(params.to) : undefined;
  const search = params.search;

  // Fetch initial data server-side for SEO and initial render
  const initialData = await getAllTransactions({
    householdId: session.user.householdId,
    page,
    limit,
    type,
    category,
    currency,
    from,
    to,
    search,
  });

  return (
    <TransactionsPageClient
      initialData={initialData}
      initialParams={{
        limit,
        type,
        category,
        currency,
        from,
        to,
        search,
      }}
    />
  );
}
