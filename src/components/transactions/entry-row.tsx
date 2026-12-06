import CategoryTile from '@/components/home/category-tile';
import type { TransactionType } from '@/generated/prisma';
import { formatSignedMoney } from '@/lib/format-money';
import { cn } from '@/lib/utils';
import Link from 'next/link';

/**
 * One entry as Home and the Spending list show it: the category tile, the
 * description over a detail line, the signed amount; a link to its details.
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
  };
  detail: string;
}) {
  const income = entry.type === 'INCOME';
  return (
    <Link
      href={`/transactions/${entry.id}`}
      className="flex min-h-16 items-center gap-3 py-2"
    >
      <CategoryTile
        category={entry.category}
        type={entry.type}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">
          {entry.description || entry.category || 'No description'}
        </span>
        <span className="text-muted-foreground block truncate text-xs">
          {detail}
        </span>
      </span>
      <span
        className={cn(
          'shrink-0 font-bold',
          income ? 'text-income' : 'text-foreground'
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
