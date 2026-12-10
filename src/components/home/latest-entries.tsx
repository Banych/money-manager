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
      className="rounded-2xl bg-card px-4 py-2 text-card-foreground"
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
          className="flex min-h-11 items-center px-2 text-sm font-semibold text-link"
        >
          All
        </Link>
      </div>
      {entries.length === 0 ? (
        <p className="pb-3 text-sm text-muted-foreground">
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
