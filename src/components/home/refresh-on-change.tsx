'use client';

import { isSuccessfulMutation, refreshOnArrival } from '@/lib/home';
import { useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';

/**
 * Renders a server page (Home by default, or `page`) again after a saved
 * change and when the app comes back into view, so the partner's entries
 * show up. A change saved in a modal (the "+", "Add account") is refreshed
 * on returning to the page: `router.back()` restores the page rendered
 * before it.
 */
export default function RefreshOnChange({
  page = '/dashboard',
}: {
  page?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const changed = useRef(false);

  useEffect(() => {
    const unsubscribe = queryClient.getMutationCache().subscribe((event) => {
      if (!isSuccessfulMutation(event)) return;
      changed.current = true;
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
    if (!refreshOnArrival(pathname, changed.current, page)) return;
    changed.current = false;
    router.refresh();
  }, [pathname, router, page]);

  return null;
}
