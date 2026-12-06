'use client';

import { isSuccessfulMutation } from '@/lib/home';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Renders the server page again after any saved change (the add modal closes
 * with `router.back()`, which does not) and when the app comes back into
 * view, so the partner's entries show up.
 */
export default function RefreshOnChange() {
  const router = useRouter();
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

  return null;
}
