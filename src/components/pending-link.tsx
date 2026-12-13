'use client';

import { isBusy, nextPendingCount } from '@/lib/pending';
import { cn } from '@/lib/utils';
import Link, { useLinkStatus } from 'next/link';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';

const PendingContext = createContext<((change: 1 | -1) => void) | null>(null);

/**
 * The part of a page a pending link changes: it dims, with `aria-busy`,
 * from the tap until the new render lands. A search-param change keeps the
 * old page on screen while the server renders (no `loading.tsx`), so
 * without this a tap shows nothing for as long as that takes (issue 220).
 */
export function PendingRegion({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  const [count, setCount] = useState(0);
  const report = useCallback(
    (change: 1 | -1) => setCount((c) => nextPendingCount(c, change)),
    []
  );
  const busy = isBusy(count);
  return (
    <PendingContext.Provider value={report}>
      <div
        aria-busy={busy || undefined}
        data-busy={busy || undefined}
        className={cn(
          'transition-opacity duration-200 data-busy:opacity-60',
          className
        )}
      >
        {children}
      </div>
    </PendingContext.Provider>
  );
}

function PendingMarker() {
  const { pending } = useLinkStatus();
  const report = useContext(PendingContext);
  useEffect(() => {
    if (!pending || !report) return;
    report(1);
    return () => report(-1);
  }, [pending, report]);
  return pending ? (
    <span
      data-link-pending
      hidden
    />
  ) : null;
}

/**
 * A `Link` that pulses while its navigation is pending and tells the
 * enclosing {@link PendingRegion}. Next drops the pending state of a link
 * whose page was prefetched whole; these pages are dynamic, so it shows.
 */
export function PendingLink({
  children,
  className,
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link
      {...props}
      className={cn(
        'has-[[data-link-pending]]:motion-safe:animate-pulse',
        className
      )}
    >
      <PendingMarker />
      {children}
    </Link>
  );
}
