'use client';

import {
  isSuccessfulMutation,
  pageIsStale,
  refreshOnArrival,
} from '@/lib/home';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

// Counted by `ChangeCounter` in the root layout, on every page, so a page
// that was unmounted while a change was saved elsewhere (Spending's "+", a
// trip on Shopping, an entry deleted on its own page) still renders again
// when `router.back()` restores it.
let changes = 0;
const seen = new Map<string, number>();

/**
 * Renders a server page (Home by default, or `page`) again after a saved
 * change and when the app comes back into view, so the partner's entries
 * show up. A change saved in a modal (the "+", "Add account") or on another
 * page (an entry's page) is refreshed on returning to the page:
 * `router.back()` restores the page rendered before it.
 */
export default function RefreshOnChange({
  page = '/dashboard',
}: {
  page?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  useEffect(() => {
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (isSuccessfulMutation(event)) router.refresh();
    });
    const onVisible = () => {
      if (document.visibilityState === 'visible') router.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [queryClient, router]);

  useEffect(() => {
    const stale = pageIsStale(seen.get(page), changes);
    if (pathname === page) seen.set(page, changes);
    if (!refreshOnArrival(pathname, stale, page)) return;
    router.refresh();
  }, [pathname, router, page]);

  return null;
}

/**
 * Counts saved changes for every `RefreshOnChange`, mounted once in the
 * root layout so a change saved on a page without one is counted too.
 */
export function ChangeCounter() {
  const queryClient = useQueryClient();
  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (isSuccessfulMutation(event)) changes += 1;
      }),
    [queryClient]
  );
  return null;
}
