'use client';

import {
  isSuccessfulMutation,
  pageIsStale,
  refreshOnArrival,
} from '@/lib/home';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';

// Shared by every instance, so a page that was unmounted while a change was
// saved on another page that mounts this component (the account page while
// one of its entries is deleted on the entry's own page) still renders again
// when `router.back()` restores it. A change saved where no instance is
// mounted (Spending, Shopping) is not counted (parked).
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
      if (!isSuccessfulMutation(event)) return;
      changes += 1;
      router.refresh();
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
