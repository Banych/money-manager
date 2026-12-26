import {
  DESKTOP_LINKS,
  MOBILE_TABS,
  canGoBack,
  isActivePath,
  needsFullLoad,
  topBarAccount,
  accountMenuLabel,
  backLinkLabel,
  backLinkPlace,
  scrollBehavior,
} from '@/lib/nav';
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

describe('topBarAccount', () => {
  // "Loading..." in the top bar read as the page loading (issue 220).
  it('holds the place with a blank while the session loads', () => {
    expect(topBarAccount('loading', false)).toBe('placeholder');
    expect(topBarAccount('loading', true)).toBe('placeholder');
  });

  it('shows the profile menu for a session with a user', () => {
    expect(topBarAccount('authenticated', true)).toBe('profile');
  });

  it('offers sign-in otherwise, a revoked session without a user included', () => {
    expect(topBarAccount('authenticated', false)).toBe('sign-in');
    expect(topBarAccount('unauthenticated', false)).toBe('sign-in');
  });
});

describe('canGoBack', () => {
  // A page opened from a link, a new tab or the installed app's first screen
  // has nothing of this app to go back to: Back there would leave the app,
  // so the back link falls back to its own target.
  it("trusts the Navigation API, which counts only this site's entries", () => {
    expect(canGoBack({ navigationCanGoBack: false, historyLength: 2 })).toBe(
      false
    );
    expect(canGoBack({ navigationCanGoBack: true, historyLength: 1 })).toBe(
      true
    );
  });

  it('falls back to the history length without it', () => {
    expect(canGoBack({ historyLength: 1 })).toBe(false);
    expect(canGoBack({ historyLength: 2 })).toBe(true);
  });
});

describe('accountMenuLabel', () => {
  it('names the menu after the user', () => {
    expect(accountMenuLabel({ name: 'Anna Kowalska', email: 'a@x.pl' })).toBe(
      'Account menu, Anna Kowalska'
    );
  });
  it('falls back to the email, then to the bare name', () => {
    expect(accountMenuLabel({ name: ' ', email: 'a@x.pl' })).toBe(
      'Account menu, a@x.pl'
    );
    expect(accountMenuLabel({ name: null, email: null })).toBe('Account menu');
  });
});

describe('scrollBehavior', () => {
  it('jumps at once when the phone asks for less motion', () => {
    expect(scrollBehavior(true)).toBe('auto');
    expect(scrollBehavior(false)).toBe('smooth');
  });
});

describe('backLinkLabel', () => {
  it('names the place it falls back to when there is no page to go back to', () => {
    expect(backLinkLabel('/transactions', false)).toBe('Spending');
    expect(backLinkLabel('/accounts', false)).toBe('Accounts');
  });

  it('says Back when it will return to the previous page', () => {
    expect(backLinkLabel('/transactions', true)).toBe('Back');
  });
});

describe('backLinkPlace', () => {
  it('reads the names from the top bar', () => {
    expect(backLinkPlace('/dashboard')).toBe('Home');
    expect(backLinkPlace('/reports')).toBe('Report');
  });

  it('says Back for a place the top bar does not name', () => {
    expect(backLinkPlace('/shopping/prices')).toBe('Back');
  });
});

describe('needsFullLoad', () => {
  it('is for the open page when its address can carry a choice', () => {
    expect(needsFullLoad('/reports', '/reports')).toBe(true);
    expect(needsFullLoad('/dashboard', '/dashboard')).toBe(true);
    expect(needsFullLoad('/transactions', '/transactions')).toBe(true);
  });

  it('leaves every other tap to the client router', () => {
    expect(needsFullLoad('/dashboard', '/reports')).toBe(false);
    expect(needsFullLoad('/transactions/abc', '/transactions')).toBe(false);
    expect(needsFullLoad('/shopping', '/shopping')).toBe(false);
    expect(needsFullLoad(null, '/reports')).toBe(false);
  });
});
