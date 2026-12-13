/**
 * How many links inside a pending region are waiting for their page: one
 * starts when a tap's navigation begins, ends when it lands or is replaced.
 * Never below zero, so an end without its start cannot hide the next one.
 */
export function nextPendingCount(count: number, change: 1 | -1): number {
  return Math.max(0, count + change);
}

/** Whether a pending region shows that a tap is loading. */
export function isBusy(count: number): boolean {
  return count > 0;
}
