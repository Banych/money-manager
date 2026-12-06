import { resolveTimeZone, TIME_ZONE_COOKIE } from '@/lib/time-zone';
import { cookies } from 'next/headers';

/** The zone the request's `tz` cookie names, else `'UTC'`. */
export async function getRequestTimeZone(): Promise<string> {
  return resolveTimeZone((await cookies()).get(TIME_ZONE_COOKIE)?.value);
}
