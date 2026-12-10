import EntryRow from '@/components/transactions/entry-row';
import type { TransactionsListResponse } from '@/hooks/useTransactions';
import { dayAnchorId } from '@/lib/spending-week';
import type { DayGroup } from '@/lib/spending';

type Entry = TransactionsListResponse['data'][number];

/** Entries by day, each day headed by its whole total (Spending, the account page). */
export default function DayGroups({
  groups,
  detail,
}: {
  groups: DayGroup<Entry>[];
  detail: (entry: Entry) => string;
}) {
  return groups.map((group) => (
    <section
      key={group.day}
      id={dayAnchorId(group.day)}
      aria-label={group.label}
      className="scroll-mt-20 space-y-2"
    >
      <div className="flex items-baseline justify-between gap-3 px-1 text-sm text-muted-foreground">
        <h2>{group.label}</h2>
        <span className="text-right">{group.total}</span>
      </div>
      <ul className="rounded-2xl bg-card px-4 text-card-foreground">
        {group.rows.map((entry) => (
          <li key={entry.id}>
            <EntryRow
              entry={entry}
              detail={detail(entry)}
            />
          </li>
        ))}
      </ul>
    </section>
  ));
}
