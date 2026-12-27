'use client';

import FilterChips from '@/components/spending/filter-chips';
import WeekStrip from '@/components/spending/week-strip';
import DayGroups from '@/components/transactions/day-groups';
import { Button } from '@/components/ui/button';
import { INFINITE_TRANSACTIONS_LIMIT } from '@/constants/transactions';
import {
  useInfiniteAllTransactions,
  useWeekTotals,
  type TransactionsListResponse,
} from '@/hooks/useTransactions';
import type { WeekTotals } from '@/lib/queries/transactions';
import {
  entryDetail,
  filtersToQuery,
  groupByDay,
  isFiltered,
  listTotalLine,
  mergeDayTotals,
  withoutChip,
  type ChipKey,
  type SpendingFilters,
} from '@/lib/spending';
import {
  currentWeek as weekOf,
  dayAnchorId,
  followCurrentWeek,
  jumpStep,
  weekParam,
} from '@/lib/spending-week';
import { useDebouncedValue, useIntersection } from '@mantine/hooks';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { browserPrefersReducedMotion, scrollBehavior } from '@/lib/nav';
import PageHeading from '@/components/ui/page-heading';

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
  const router = useRouter();

  // A page left open across Monday midnight asks the server for the new
  // week (it decides "this week"), checked on return and every minute.
  // Asked once per server week: a phone clock set to another day would
  // otherwise refresh every minute. Not asked with no signal, where a
  // refresh loads the page and drops an open form: asked once it is back.
  const askedFor = useRef<string | null>(null);
  useEffect(() => {
    const check = () => {
      if (document.visibilityState !== 'visible') return;
      if (navigator.onLine === false) return;
      if (askedFor.current === currentWeek) return;
      if (weekOf(new Date(), timeZone) === currentWeek) return;
      askedFor.current = currentWeek;
      router.refresh();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    const timer = window.setInterval(check, 60_000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      window.clearInterval(timer);
    };
  }, [currentWeek, timeZone, router]);

  // Once it has, a strip left on the old "this week" moves with it.
  const [renderedWeek, setRenderedWeek] = useState(currentWeek);
  if (renderedWeek !== currentWeek) {
    setRenderedWeek(currentWeek);
    setWeek((shown) => followCurrentWeek(shown, renderedWeek, currentWeek));
  }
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
    { ...query, limit: INFINITE_TRANSACTIONS_LIMIT, timeZone },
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
    return groupByDay(
      pages.flatMap((page) => page.data),
      mergeDayTotals(pages),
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
      document.getElementById(dayAnchorId(jumpTo))?.scrollIntoView({
        behavior: scrollBehavior(browserPrefersReducedMotion()),
        block: 'start',
      });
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
  const filtered = isFiltered(query);
  // The whole filtered list's total, from page 1 (later pages carry none).
  const firstPage = data?.pages[0];
  const totalLine =
    filtered && firstPage?.totals
      ? listTotalLine(firstPage.totals, firstPage.total, query)
      : null;

  return (
    <div className="container mx-auto max-w-2xl space-y-4 px-4 py-6">
      <PageHeading>Spending</PageHeading>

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
        <div className="rounded-2xl bg-card p-6 text-center">
          <p className="text-destructive">The entries did not load.</p>
          <Button
            onClick={() => refetch()}
            className="mt-4"
          >
            Try again
          </Button>
        </div>
      ) : isPending ? (
        <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
          <Loader2
            aria-hidden
            className="size-4 animate-spin"
          />
          Loading entries
        </p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl bg-card p-6 text-sm text-muted-foreground">
          {filtered
            ? 'No entries match these filters. Remove a filter to see more.'
            : 'No entries yet. Tap + to log the first one.'}
        </p>
      ) : (
        <>
          {totalLine && (
            <p
              aria-live="polite"
              className="px-1 text-sm font-medium text-muted-foreground"
            >
              {totalLine}
            </p>
          )}
          <DayGroups
            groups={groups}
            detail={(entry) => entryDetail(entry)}
          />
          <div
            ref={endRef}
            className="flex min-h-11 items-center justify-center gap-2 text-sm text-muted-foreground"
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
