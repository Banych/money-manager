import EntryRow from '@/components/transactions/entry-row';
import { authorName } from '@/lib/author';
import { entryWhen } from '@/lib/home';
import type { TransactionListItem } from '@/lib/queries/transactions';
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
            const who = authorName(entry.user);
            const when = entryWhen(entry.date, now, timeZone);
            return (
              <li key={entry.id}>
                <EntryRow
                  entry={entry}
                  detail={who ? `${who}, ${when}` : when}
                />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
