import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';

/**
 * The shapes a page shows while its server render waits for the database
 * (UI pass, batch 1 item 3), one per route's `loading.tsx`. Each copies its
 * page's frame so nothing jumps when the page arrives. Screen readers hear
 * one "Loading…"; the shapes are hidden from them. No heading: the page
 * brings its own.
 */

/** A grey block that pulses, still for reduced motion. */
function Block({
  className,
  ...props
}: {
  className?: string;
  'data-shape'?: string;
}) {
  return (
    <Skeleton
      {...props}
      className={cn('bg-muted motion-reduce:animate-none', className)}
    />
  );
}

function Loading({
  frame,
  column,
  children,
}: {
  frame: string;
  column?: string;
  children: ReactNode;
}) {
  return (
    <div className={frame}>
      <p
        role="status"
        className="sr-only"
      >
        Loading…
      </p>
      <div
        aria-hidden="true"
        className={column}
      >
        {children}
      </div>
    </div>
  );
}

/** Rows of an entry list: a tile, two lines, an amount. */
function Rows({ count }: { count: number }) {
  return (
    <div className="flex flex-col divide-y divide-border rounded-2xl bg-card px-4 py-1">
      {Array.from({ length: count }, (_, index) => (
        <div
          key={index}
          className="flex min-h-16 items-center gap-3 py-2"
        >
          <Block className="h-10 w-10 shrink-0 rounded-xl" />
          <div className="flex flex-1 flex-col gap-2">
            <Block className="h-4 w-2/5" />
            <Block className="h-3 w-1/4" />
          </div>
          <Block className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Home (`/dashboard`): the hero, the currency tiles, the shopping card, the latest entries. */
export function HomeSkeleton() {
  return (
    <Loading
      frame="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8"
      column="mx-auto flex max-w-4xl flex-col gap-3"
    >
      <Block className="h-56 rounded-3xl" />
      <div className="grid grid-cols-2 gap-3">
        <Block className="h-20 rounded-2xl" />
        <Block className="h-20 rounded-2xl" />
      </div>
      <Block className="h-20 rounded-2xl" />
      <Rows count={3} />
    </Loading>
  );
}

/** Spending (`/transactions`): the title, the week strip, the chips, a day of entries. */
export function SpendingSkeleton() {
  return (
    <Loading
      frame="container mx-auto max-w-2xl px-4 py-6"
      column="flex flex-col gap-4"
    >
      <Block className="h-9 w-40" />
      <Block className="h-36 rounded-2xl" />
      <div className="flex gap-2">
        <Block className="h-11 w-24 rounded-full" />
        <Block className="h-11 w-28 rounded-full" />
        <Block className="h-11 w-20 rounded-full" />
      </div>
      <Block className="h-4 w-32" />
      <Rows count={5} />
    </Loading>
  );
}

/**
 * The report (`/reports`): the currency chips, the hero, the categories,
 * the trend. The page shows its chips only with two currencies; the outline
 * always does, since the family's months have two (a one-currency month
 * moves up by a chip row when it lands).
 */
export function ReportSkeleton() {
  return (
    <Loading
      frame="container mx-auto max-w-2xl px-4 py-4 md:py-8"
      column="flex flex-col gap-3"
    >
      <div
        data-shape="chips"
        className="flex gap-2"
      >
        <Block className="h-11 w-17 rounded-full" />
        <Block className="h-11 w-17 rounded-full" />
      </div>
      <Block
        data-shape="hero"
        className="h-60 rounded-3xl"
      />
      <Rows count={4} />
      <Block className="h-40 rounded-2xl" />
    </Loading>
  );
}

/** An entry's page (`/transactions/[id]`): back link, the amount card, the facts. */
export function EntrySkeleton() {
  return (
    <Loading
      frame="min-h-screen bg-background px-4 py-4 sm:px-6 md:py-8 lg:px-8"
      column="mx-auto flex max-w-2xl flex-col gap-4"
    >
      <Block className="h-6 w-20" />
      <div className="flex flex-col gap-3 rounded-2xl bg-card p-4">
        <Block className="h-10 w-10 rounded-xl" />
        <Block className="h-7 w-3/5" />
        <Block className="h-12 w-2/5" />
      </div>
      <div className="flex flex-col gap-4 rounded-2xl bg-card p-4">
        <Block className="h-5 w-full" />
        <Block className="h-5 w-full" />
        <Block className="h-5 w-full" />
      </div>
    </Loading>
  );
}

/**
 * An entry's edit page (`/transactions/[id]/edit`): the back button and
 * title, the six fields of `EditTransactionForm` (type, amount, account,
 * description, category, date; the date holds the day and the time side by
 * side), then Cancel and Save.
 */
export function EntryFormSkeleton() {
  return (
    <Loading frame="container mx-auto max-w-2xl px-4 py-8">
      <div className="mb-4 flex items-center gap-4">
        <Block className="size-8 shrink-0" />
        <div className="flex flex-1 flex-col gap-1">
          <Block className="h-7 w-48" />
          <Block className="h-6 w-64 max-w-full" />
        </div>
      </div>
      <div className="space-y-4">
        {ENTRY_FORM_CONTROLS.map((height, index) => (
          <div
            key={index}
            data-shape="field"
            className="grid gap-2"
          >
            <Block className="h-3.5 w-24" />
            <Block className={cn('w-full', height)} />
          </div>
        ))}
        <div className="flex gap-3 pt-4">
          <Block className="h-9 flex-1" />
          <Block className="h-9 flex-1" />
        </div>
      </div>
    </Loading>
  );
}

/** Each field's control height in `EditTransactionForm`, in its order. */
const ENTRY_FORM_CONTROLS = ['h-9', 'h-9', 'h-9', 'h-9', 'h-9', 'h-11'];
