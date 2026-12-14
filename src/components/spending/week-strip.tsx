'use client';

import { formatMoney } from '@/lib/format-money';
import type { WeekTotals } from '@/lib/queries/transactions';
import {
  emptyWeekText,
  hasNextWeek,
  stripCurrency,
  swipeDirection,
  weekBars,
  weekCurrencies,
  weekIsEmpty,
  weekLabel,
} from '@/lib/spending-week';
import { addDays } from '@/lib/time-zone';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef } from 'react';

/**
 * The Spending week strip: the week's total on cobalt, then a bar per day
 * stacked by category colour. Arrows or a sideways swipe change the week; a
 * day with entries jumps to its group in the list.
 */
export default function WeekStrip({
  totals,
  isError,
  isLoadingWeek,
  week,
  currentWeek,
  filterCurrency,
  picked,
  onPick,
  onWeek,
  onDay,
  pendingDay,
  now,
  timeZone,
}: {
  /** The week shown, or the one before while it loads. */
  totals: WeekTotals | undefined;
  isError: boolean;
  /** `totals` is still the previous week's. */
  isLoadingWeek: boolean;
  week: string;
  currentWeek: string;
  /** The list's currency filter; it fixes the strip's currency. */
  filterCurrency: string | undefined;
  picked: string | undefined;
  onPick: (currency: string) => void;
  onWeek: (week: string) => void;
  onDay: (day: string) => void;
  /** A tapped day whose group is still loading. */
  pendingDay: string | null;
  now: Date;
  timeZone: string;
}) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const canGoNext = hasNextWeek(week, currentWeek);
  const go = (direction: 'previous' | 'next') => {
    if (direction === 'next' && !canGoNext) return;
    onWeek(addDays(week, direction === 'next' ? 7 : -7));
  };

  const currency = totals
    ? stripCurrency(totals, filterCurrency, picked)
    : null;
  const currencies = totals && !filterCurrency ? weekCurrencies(totals) : [];
  const { total, bars } = totals
    ? weekBars(totals, currency, now, timeZone)
    : { total: 0, bars: [] };
  const income = totals?.type === 'INCOME';
  const label = weekLabel(week, now, timeZone);
  // Nothing this week: just the header, so the list starts higher up. Kept
  // on a failed refresh (the stale answer still holds), so `currency` is
  // set whenever this is false and there are totals.
  const empty = Boolean(totals) && weekIsEmpty(total, currency);

  return (
    <section
      aria-label={`Week: ${label}`}
      className="touch-pan-y overflow-hidden rounded-3xl bg-card text-card-foreground select-none"
      onPointerDown={(e) => {
        start.current = { x: e.clientX, y: e.clientY };
        swiped.current = false;
      }}
      onPointerUp={(e) => {
        if (!start.current) return;
        const direction = swipeDirection(
          e.clientX - start.current.x,
          e.clientY - start.current.y
        );
        start.current = null;
        if (direction) {
          swiped.current = true;
          go(direction);
        }
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onClickCapture={(e) => {
        // The click that ends a swipe is not a tap on a day.
        if (swiped.current) {
          swiped.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div
        className={cn(
          'bg-primary px-2 pt-2 text-primary-foreground',
          empty ? 'pb-3' : 'pb-4'
        )}
      >
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => go('previous')}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full"
          >
            <ChevronLeft
              aria-hidden
              className="size-5"
            />
          </button>
          <p
            className="text-sm font-medium"
            aria-live="polite"
          >
            {label}
            {income && ' · income'}
          </p>
          <button
            type="button"
            aria-label="Next week"
            onClick={() => go('next')}
            disabled={!canGoNext}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full disabled:opacity-30"
          >
            <ChevronRight
              aria-hidden
              className="size-5"
            />
          </button>
        </div>
        <div className="flex items-end justify-between gap-3 px-3">
          <p
            className={cn(
              empty
                ? 'text-lg font-semibold'
                : 'text-4xl leading-tight font-extrabold [font-stretch:75%]',
              isLoadingWeek && 'opacity-60'
            )}
          >
            {isError && !totals
              ? 'Not loaded'
              : empty
                ? emptyWeekText(week, currentWeek, income, isLoadingWeek)
                : currency
                  ? formatMoney(total, currency)
                  : 'Loading…'}
          </p>
          {currencies.length > 1 && (
            <nav
              aria-label="Week currency"
              className="-mr-2 flex flex-wrap justify-end"
            >
              {currencies.map((code) => (
                <button
                  key={code}
                  type="button"
                  aria-pressed={code === currency}
                  onClick={() => onPick(code)}
                  className="flex min-h-11 min-w-11 items-center justify-center px-1"
                >
                  <span
                    className={cn(
                      'rounded-full border border-current px-2.5 py-0.5 text-xs font-semibold',
                      code === currency && 'bg-primary-foreground text-primary'
                    )}
                  >
                    {code}
                  </span>
                </button>
              ))}
            </nav>
          )}
        </div>
      </div>

      {bars.length > 0 && !empty && (
        <ol
          className={cn(
            'grid grid-cols-7 gap-1.5 px-3 pt-3 pb-1',
            isLoadingWeek && 'opacity-60'
          )}
        >
          {bars.map((bar) => (
            <li key={bar.day}>
              <button
                type="button"
                aria-label={bar.label}
                aria-current={bar.isToday ? 'date' : undefined}
                // Not `disabled`: a disabled button can swallow the pointer
                // events a swipe starting on it needs.
                aria-disabled={bar.total <= 0}
                onClick={() => {
                  // While the next week loads, these bars are the last one's.
                  if (bar.total > 0 && !isLoadingWeek) onDay(bar.day);
                }}
                className="flex w-full flex-col items-center gap-1 pb-1"
              >
                <span
                  aria-hidden
                  className={cn(
                    'flex h-20 w-full flex-col-reverse overflow-hidden rounded-lg bg-muted',
                    // Nothing that day: a baseline, unlike a day still to come.
                    bar.isEmptyPast && 'border-b-2 border-muted-foreground/40',
                    bar.isFuture && 'opacity-50',
                    pendingDay === bar.day && 'animate-pulse'
                  )}
                >
                  {bar.segments.map((segment) => (
                    <span
                      key={segment.key}
                      className="w-full shrink-0"
                      style={{
                        height: `${segment.percent}%`,
                        backgroundColor: segment.color,
                      }}
                    />
                  ))}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'flex size-6 items-center justify-center rounded-full text-xs',
                    bar.isToday
                      ? 'bg-primary font-bold text-primary-foreground'
                      : 'text-muted-foreground'
                  )}
                >
                  {bar.letter}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
