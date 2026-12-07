import CategoryTile from '@/components/home/category-tile';
import type { TransactionType } from '@/generated/prisma';
import { formatSignedMoney } from '@/lib/format-money';
import { entryTitle, type EntryTransfer } from '@/lib/spending';
import { cn } from '@/lib/utils';
import { ArrowLeftRight } from 'lucide-react';
import Link from 'next/link';

/** A transfer side's tile: two arrows on the neutral ground, no category. */
export function TransferTile() {
  return (
    <span
      aria-hidden
      className="bg-muted text-foreground flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
    >
      <ArrowLeftRight className="size-5" />
    </span>
  );
}

/**
 * One entry as Home and the Spending list show it: the category tile, the
 * description over a detail line, the signed amount; a link to its details.
 * A transfer side gets the two-arrow tile and a neutral amount: it is
 * neither spending nor income.
 */
export default function EntryRow({
  entry,
  detail,
}: {
  entry: {
    id: string;
    type: TransactionType;
    category: string | null;
    description: string | null;
    amount: number;
    account: { currency: string };
    transfer?: EntryTransfer | null;
  };
  detail: string;
}) {
  const income = entry.type === 'INCOME';
  return (
    <Link
      href={`/transactions/${entry.id}`}
      className="flex min-h-16 items-center gap-3 py-2"
    >
      {entry.transfer ? (
        <TransferTile />
      ) : (
        <CategoryTile
          category={entry.category}
          type={entry.type}
        />
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{entryTitle(entry)}</span>
        <span className="text-muted-foreground block truncate text-xs">
          {detail}
        </span>
      </span>
      <span
        className={cn(
          'shrink-0 font-bold',
          income && !entry.transfer ? 'text-income' : 'text-foreground'
        )}
      >
        {formatSignedMoney(
          entry.amount,
          entry.account.currency,
          income ? 'in' : 'out'
        )}
      </span>
    </Link>
  );
}
