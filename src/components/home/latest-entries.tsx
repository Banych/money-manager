import CategoryTile from '@/components/home/category-tile';
import { authorName } from '@/lib/author';
import { formatMoney } from '@/lib/format-money';
import { entryWhen } from '@/lib/home';
import type { TransactionListItem } from '@/lib/queries/transactions';
import { cn } from '@/lib/utils';
import Link from 'next/link';

/** The household's newest entries, with who logged them and when. */
export default function LatestEntries({
  entries,
  now,
  timeZone,
}: {
  entries: TransactionListItem[];
  now: Date;
  timeZone: string;
}) {
  return (
    <section
      aria-labelledby="latest-heading"
      className="bg-card text-card-foreground rounded-2xl px-4 py-2"
    >
      <div className="flex items-center justify-between">
        <h2
          id="latest-heading"
          className="font-bold"
        >
          Latest
        </h2>
        <Link
          href="/transactions"
          className="text-primary flex min-h-11 items-center px-2 text-sm font-semibold"
        >
          All
        </Link>
      </div>
      {entries.length === 0 ? (
        <p className="text-muted-foreground pb-3 text-sm">
          No entries yet. Tap + to log the first one.
        </p>
      ) : (
        <ul>
          {entries.map((entry) => {
            const income = entry.type === 'INCOME';
            const who = authorName(entry.user);
            const when = entryWhen(entry.date, now, timeZone);
            return (
              <li key={entry.id}>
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
                      {who ? `${who}, ${when}` : when}
                    </span>
                  </span>
                  <span
                    className={cn(
                      'shrink-0 font-bold',
                      income ? 'text-income' : 'text-foreground'
                    )}
                  >
                    {income ? '+' : '-'}
                    {formatMoney(entry.amount, entry.account.currency)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
