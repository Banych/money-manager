import { DESKTOP_LINKS, MOBILE_TABS, canGoBack, isActivePath } from '@/lib/nav';
import { describe, expect, it } from 'vitest';

describe('navigation', () => {
  it('lists the four phone tabs in order', () => {
    expect(MOBILE_TABS.map((t) => t.label)).toEqual([
      'Home',
      'Spending',
      'Shopping',
      'Report',
    ]);
  });

  it('keeps Accounts on desktop', () => {
    expect(DESKTOP_LINKS.map((t) => t.href)).toContain('/accounts');
  });

  it('matches Home only exactly', () => {
    expect(isActivePath('/dashboard', '/dashboard')).toBe(true);
    expect(isActivePath('/dashboard/x', '/dashboard')).toBe(false);
  });

  it('matches sections by whole path segments', () => {
    expect(isActivePath('/transactions', '/transactions')).toBe(true);
    expect(isActivePath('/transactions/abc/edit', '/transactions')).toBe(true);
    expect(isActivePath('/transactionsx', '/transactions')).toBe(false);
    expect(isActivePath('/shopping/recipes/1', '/shopping')).toBe(true);
    expect(isActivePath('/accounts', '/transactions')).toBe(false);
  });
});

describe('canGoBack', () => {
  // A page opened from a link, a reload in a new tab or the installed app's
  // first screen has only itself in the history: Back there would leave the
  // app, so the back link falls back to its own target.
  it('goes back only when there is an earlier entry', () => {
    expect(canGoBack(1)).toBe(false);
    expect(canGoBack(0)).toBe(false);
    expect(canGoBack(2)).toBe(true);
  });
});
