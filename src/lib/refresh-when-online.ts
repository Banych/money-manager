/**
 * Runs `refresh` now, or once the signal is back when there is none.
 * `router.refresh()` with no network falls back to loading the page, which
 * drops an open form and what was typed in it. Returns the cancel; asking
 * again with the same function while waiting still runs it once.
 */
export function refreshWhenOnline(refresh: () => void): () => void {
  if (navigator.onLine !== false) {
    refresh();
    return () => {};
  }
  window.addEventListener('online', refresh, { once: true });
  return () => window.removeEventListener('online', refresh);
}
