/** The transaction page's rules, kept out of the page so Vitest can test them. */

/**
 * When an entry happened, in the phone's zone: "Sun, 6 Dec 2026, 00:30".
 * The page renders it on the server only, so it cannot differ on hydration.
 */
export function transactionWhen(date: Date | string, zone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: zone,
  }).format(new Date(date));
}
