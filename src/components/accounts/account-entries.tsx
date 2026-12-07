'use client';

import DayGroups from '@/components/transactions/day-groups';
import { Button } from '@/components/ui/button';
import { ACCOUNT_ENTRIES_LIMIT } from '@/constants/transactions';
import {
  useInfiniteAllTransactions,
  type TransactionsListResponse,
} from '@/hooks/useTransactions';
import { entryDetail, groupByDay, mergeDayTotals } from '@/lib/spending';
import { Loader2 } from 'lucide-react';
import { useMemo } from 'react';

/**
 * The account page's entries by day, as on Spending: each day header is the
 * whole day's total for this account from the server, and "Show more" loads
 * the next page.
 */
export default function AccountEntries({
  accountId,
  initialPage,
  timeZone,
  now,
}: {
  accountId: string;
  initialPage: TransactionsListResponse;
  timeZone: string;
  /** The server's render time, ISO: labels "today" the same on both sides. */
  now: string;
}) {
  const {
    data,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteAllTransactions(
    { accountId, limit: ACCOUNT_ENTRIES_LIMIT, timeZone },
    initialPage,
    Date.parse(now)
  );

  const groups = useMemo(() => {
    const pages = data?.pages ?? [];
    return groupByDay(
      pages.flatMap((page) => page.data),
      mergeDayTotals(pages),
      new Date(now),
      timeZone
    );
  }, [data, now, timeZone]);

  if (isError) {
    return (
      <div className="bg-card rounded-2xl p-6 text-center">
        <p className="text-destructive">The entries did not load.</p>
        <Button
          onClick={() => refetch()}
          className="mt-4"
        >
          Try again
        </Button>
      </div>
    );
  }
  if (groups.length === 0) {
    return (
      <p className="bg-card text-muted-foreground rounded-2xl p-6 text-sm">
        No entries yet. Tap + to log the first one.
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <DayGroups
        groups={groups}
        detail={(entry) => entryDetail(entry, { account: false })}
      />
      {hasNextPage && (
        <Button
          variant="outline"
          className="min-h-11"
          disabled={isFetchingNextPage}
          onClick={() => fetchNextPage()}
        >
          {isFetchingNextPage && (
            <Loader2
              aria-hidden
              className="size-4 animate-spin"
            />
          )}
          Show more
        </Button>
      )}
    </div>
  );
}
