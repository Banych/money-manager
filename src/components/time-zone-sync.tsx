'use client';

import { readCookie, TIME_ZONE_COOKIE, timeZoneCookie } from '@/lib/time-zone';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Keeps the `tz` cookie on the phone's zone, so server pages count days and
 * months in it. When it changes (the first visit, or travel), the page is
 * rendered again once in the new zone.
 */
export default function TimeZoneSync() {
  const router = useRouter();

  useEffect(() => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!zone || readCookie(document.cookie, TIME_ZONE_COOKIE) === zone) return;
    document.cookie = timeZoneCookie(zone);
    router.refresh();
  }, [router]);

  return null;
}
