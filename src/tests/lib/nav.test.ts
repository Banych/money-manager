import { DESKTOP_LINKS, MOBILE_TABS, isActivePath } from '@/lib/nav';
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
