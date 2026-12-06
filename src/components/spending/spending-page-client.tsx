'use client';

import FilterChips from '@/components/spending/filter-chips';
import WeekStrip from '@/components/spending/week-strip';
import EntryRow from '@/components/transactions/entry-row';
import { Button } from '@/components/ui/button';
import { INFINITE_TRANSACTIONS_LIMIT } from '@/constants/transactions';
import {
  useInfiniteAllTransactions,
  useWeekTotals,
  type TransactionsListResponse,
} from '@/hooks/useTransactions';
import type { DayTotal, WeekTotals } from '@/lib/queries/transactions';
import {
  entryDetail,
  filtersToQuery,
  groupByDay,
  withoutChip,
  type ChipKey,
  type SpendingFilters,
} from '@/lib/spending';
import { dayAnchorId, jumpStep, weekParam } from '@/lib/spending-week';
import { useDebouncedValue, useIntersection } from '@mantine/hooks';
import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

/**
 * The Spending screen: the week strip, then entries by day in the phone's
 * zone, filters as chips.
 */
export default function SpendingPageClient({
  initialPage,
  initialFilters,
  initialWeek,
  currentWeek,
  timeZone,
  now,
}: {
  initialPage: TransactionsListResponse;
  initialFilters: SpendingFilters;
  /** The week `?week=` asked for (else this one), read with the filters. */
  initialWeek: WeekTotals;
  /** This week's Monday in the phone's zone. */
  currentWeek: string;
  timeZone: string;
  /** The server's render time, ISO: labels "today" the same on both sides. */
  now: string;
}) {
  const [filters, setFilters] = useState<SpendingFilters>(() => ({
    ...initialFilters,
    search: undefined,
  }));
  const [searchText, setSearchText] = useState(initialFilters.search ?? '');
  const [search] = useDebouncedValue(searchText.trim(), 300);

  const query = useMemo(
    () => ({ ...filters, search: search || undefined }),
    [filters, search]
  );
  const queryString = filtersToQuery(query);
  const initial = queryString === filtersToQuery(initialFilters);
  const [week, setWeek] = useState(initialWeek.week);
  const [pickedCurrency, setPickedCurrency] = useState<string>();
  const [jumpTo, setJumpTo] = useState<string | null>(null);

  // The URL keeps the filters and the week without asking the server to
  // render again.
  const shownWeek = weekParam(week, currentWeek);
  const urlQuery = [queryString, shownWeek && `week=${shownWeek}`]
    .filter(Boolean)
    .join('&');
  useEffect(() => {
    window.history.replaceState(
      null,
      '',
      urlQuery ? `?${urlQuery}` : window.location.pathname
    );
  }, [urlQuery]);

  const weekTotals = useWeekTotals(
    query,
    week,
    timeZone,
    initial && week === initialWeek.week ? initialWeek : undefined,
    Date.parse(now)
  );

  const {
    data,
    isPending,
    isError,
    refetch,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useInfiniteAllTransactions(
    { ...query, limit: INFINITE_TRANSACTIONS_LIMIT },
    initial ? initialPage : undefined,
    Date.parse(now)
  );

  const { ref: endRef, entry: end } = useIntersection({ threshold: 0 });
  useEffect(() => {
    if (end?.isIntersecting && hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [end, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const groups = useMemo(() => {
    const pages = data?.pages ?? [];
    // A day on two pages comes with both; either answer is the whole day.
    const days = new Map<string, DayTotal>();
    for (const page of pages) {
      for (const day of page.days ?? []) {
        days.set(`${day.day} ${day.currency}`, day);
      }
    }
    return groupByDay(
      pages.flatMap((page) => page.data),
      [...days.values()],
      new Date(now),
      timeZone
    );
  }, [data, now, timeZone]);

  // A tapped day: load pages until its group is in the list, then scroll.
  useEffect(() => {
    if (!jumpTo || isPending) return;
    const step = jumpStep(
      jumpTo,
      groups.map((group) => group.day),
      Boolean(hasNextPage) && !isError
    );
    if (step === 'scroll') {
      document
        .getElementById(dayAnchorId(jumpTo))
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setJumpTo(null);
    } else if (step === 'missing') {
      setJumpTo(null);
    } else if (!isFetchingNextPage) {
      fetchNextPage();
    }
  }, [
    jumpTo,
    groups,
    isPending,
    isError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  ]);

  const remove = (key: ChipKey) => {
    if (key === 'search') setSearchText('');
    else setFilters(withoutChip(filters, key));
  };
  const filtered = queryString !== '';

  return (
    <div className="container mx-auto max-w-2xl space-y-4 px-4 py-6">
      <h1 className="text-3xl font-bold">Spending</h1>

      <WeekStrip
        totals={weekTotals.data}
        isError={weekTotals.isError}
        isLoadingWeek={weekTotals.isPlaceholderData}
        week={week}
        currentWeek={currentWeek}
        filterCurrency={query.currency}
        picked={pickedCurrency}
        onPick={setPickedCurrency}
        onWeek={setWeek}
        onDay={setJumpTo}
        pendingDay={jumpTo}
        now={new Date(now)}
        timeZone={timeZone}
      />

      <FilterChips
        filters={query}
        onChange={(next) => setFilters({ ...next, search: undefined })}
        searchText={searchText}
        onSearchText={setSearchText}
        onRemove={remove}
        timeZone={timeZone}
      />

      {isError ? (
        <div className="bg-card rounded-2xl p-6 text-center">
          <p className="text-destructive">The entries did not load.</p>
          <Button
            onClick={() => refetch()}
            className="mt-4"
          >
            Try again
          </Button>
        </div>
      ) : isPending ? (
        <p className="text-muted-foreground flex items-center gap-2 py-6 text-sm">
          <Loader2
            aria-hidden
            className="size-4 animate-spin"
          />
          Loading entries
        </p>
      ) : groups.length === 0 ? (
        <p className="bg-card text-muted-foreground rounded-2xl p-6 text-sm">
          {filtered
            ? 'No entries match these filters. Remove a filter to see more.'
            : 'No entries yet. Tap + to log the first one.'}
        </p>
      ) : (
        <>
          {groups.map((group) => (
            <section
              key={group.day}
              id={dayAnchorId(group.day)}
              aria-label={group.label}
              className="scroll-mt-20 space-y-2"
            >
              <div className="text-muted-foreground flex items-baseline justify-between gap-3 px-1 text-sm">
                <h2>{group.label}</h2>
                <span className="text-right">{group.total}</span>
              </div>
              <ul className="bg-card text-card-foreground rounded-2xl px-4">
                {group.rows.map((entry) => (
                  <li key={entry.id}>
                    <EntryRow
                      entry={entry}
                      detail={entryDetail(entry)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <div
            ref={endRef}
            className="text-muted-foreground flex min-h-11 items-center justify-center gap-2 text-sm"
          >
            {isFetchingNextPage ? (
              <>
                <Loader2
                  aria-hidden
                  className="size-4 animate-spin"
                />
                Loading more
              </>
            ) : hasNextPage ? null : (
              'That is everything'
            )}
          </div>
        </>
      )}
    </div>
  );
}
