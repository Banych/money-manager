import type { Metadata } from 'next';
import BackLink from '@/components/back-link';
import CategoryTile from '@/components/home/category-tile';
import RefreshOnChange from '@/components/home/refresh-on-change';
import DeleteTransactionButton from '@/components/transactions/delete-transaction-button';
import TransferDetails from '@/components/transfers/transfer-details';
import { Button } from '@/components/ui/button';
import { accountTile } from '@/lib/accounts-view';
import { getAuthSession } from '@/lib/auth';
import { authorName, authorSelect } from '@/lib/author';
import { db } from '@/lib/db';
import { formatSignedMoney } from '@/lib/format-money';
import { moneyToNumber } from '@/lib/money';
import { getTransfer } from '@/lib/queries/transfers';
import { entryTitle } from '@/lib/spending';
import { getRequestTimeZone } from '@/lib/time-zone-server';
import { transactionWhen } from '@/lib/transaction-view';
import { transferIdOf } from '@/lib/transfers/view';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

interface Props {
  params: Promise<{ id: string }>;
}

export const metadata: Metadata = {
  title: 'Entry - Money Manager',
};

const frame = 'bg-background min-h-screen px-4 py-4 sm:px-6 md:py-8 lg:px-8';
const column = 'mx-auto flex max-w-2xl flex-col gap-4';
const card = 'bg-card text-card-foreground rounded-2xl p-4';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-4 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right font-medium break-words">{children}</dd>
    </div>
  );
}

/** One entry: what, how much, when, from which account, logged by whom. */
export default async function TransactionPage({ params }: Props) {
  const { id } = await params;

  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }

  const [transaction, timeZone] = await Promise.all([
    db.transaction.findUnique({
      where: {
        id,
        account: { householdId: session.user.householdId },
      },
      include: {
        account: { select: { id: true, name: true, currency: true } },
        user: authorSelect,
        transferOut: { select: { id: true } },
        transferIn: { select: { id: true } },
      },
    }),
    getRequestTimeZone(),
  ]);
  const transferId = transaction && transferIdOf(transaction);
  const transfer =
    transferId && (await getTransfer(transferId, session.user.householdId));

  if (transfer) {
    return (
      <div className={frame}>
        <RefreshOnChange page={`/transactions/${id}`} />
        <div className={column}>
          <BackLink
            label="Back"
            href="/transactions"
            back
          />
          <TransferDetails
            transfer={transfer}
            timeZone={timeZone}
          />
        </div>
      </div>
    );
  }

  if (!transaction) {
    return (
      <div className={frame}>
        <div className={column}>
          <BackLink
            label="Back"
            href="/transactions"
            back
          />
          <div className={card}>
            <h1 className="text-2xl font-extrabold [font-stretch:75%]">
              Entry not found
            </h1>
            <p className="mt-2 text-muted-foreground">
              It may have been deleted, or it belongs to another household.
            </p>
            <Link
              href="/transactions"
              className="mt-3 inline-flex min-h-11 items-center font-semibold text-link"
            >
              Go to Spending
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const income = transaction.type === 'INCOME';
  const author = authorName(transaction.user);
  const tile = accountTile(transaction.account.id, transaction.account.name);

  return (
    <div className={frame}>
      <RefreshOnChange page={`/transactions/${transaction.id}`} />
      <div className={column}>
        <BackLink
          label="Back"
          href="/transactions"
          back
        />

        <section className={cn(card, 'flex flex-col gap-3')}>
          <div className="flex items-center gap-3">
            <CategoryTile
              category={transaction.category}
              type={transaction.type}
            />
            <span className="text-sm text-muted-foreground">
              {transaction.category || 'No category'}
            </span>
          </div>
          <h1 className="text-2xl font-extrabold break-words [font-stretch:75%]">
            {entryTitle(transaction)}
          </h1>
          <p className="flex items-baseline gap-2">
            <span
              className={cn(
                'text-5xl font-extrabold [font-stretch:75%]',
                income ? 'text-income' : 'text-foreground'
              )}
            >
              {formatSignedMoney(
                moneyToNumber(transaction.amount),
                transaction.account.currency,
                income ? 'in' : 'out'
              )}
            </span>
            <span className="text-sm text-muted-foreground">
              {income ? 'Income' : 'Expense'}
            </span>
          </p>
        </section>

        <dl className={cn(card, 'flex flex-col divide-y divide-border py-2')}>
          <Fact label="Date">
            {transactionWhen(transaction.date, timeZone)}
          </Fact>
          <Fact label="Account">
            <Link
              href={`/accounts/${transaction.account.id}`}
              className="inline-flex items-center gap-2 text-link"
            >
              <span
                aria-hidden
                className="flex size-6 shrink-0 items-center justify-center rounded-md text-xs font-bold"
                style={{ background: tile.background, color: tile.foreground }}
              >
                {tile.letter}
              </span>
              {transaction.account.name}
            </Link>
          </Fact>
          <Fact label="Category">{transaction.category || 'No category'}</Fact>
          {author && <Fact label="Logged by">{author}</Fact>}
        </dl>

        {/* Edit is the page's one strong action; delete sits apart, quiet. */}
        <div className="flex flex-col gap-6 pt-2">
          <Button
            asChild
            className="min-h-11 w-full"
          >
            <Link href={`/transactions/${transaction.id}/edit`}>Edit</Link>
          </Button>
          <DeleteTransactionButton
            transactionId={transaction.id}
            amount={moneyToNumber(transaction.amount)}
            currency={transaction.account.currency}
            type={transaction.type}
            accountName={transaction.account.name}
          />
        </div>
      </div>
    </div>
  );
}
