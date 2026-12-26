export interface NavLink {
  href: string;
  label: string;
}

/** The phone's bottom bar, in order; the "+" follows them. */
export const MOBILE_TABS: readonly NavLink[] = [
  { href: '/dashboard', label: 'Home' },
  { href: '/transactions', label: 'Spending' },
  { href: '/shopping', label: 'Shopping' },
  { href: '/reports', label: 'Report' },
];

/** The top bar's links from `md` up; Accounts stays here only. */
export const DESKTOP_LINKS: readonly NavLink[] = [
  { href: '/dashboard', label: 'Home' },
  { href: '/accounts', label: 'Accounts' },
  { href: '/transactions', label: 'Spending' },
  { href: '/shopping', label: 'Shopping' },
  { href: '/reports', label: 'Report' },
];

/**
 * Whether a link's section holds the page: Home only on `/dashboard`
 * itself, any other section on its path or below it (whole segments).
 */
export function isActivePath(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  return href !== '/dashboard' && pathname.startsWith(`${href}/`);
}

/** What the top bar's right end shows for a session state. */
export type TopBarAccount = 'placeholder' | 'profile' | 'sign-in';

/**
 * While the session loads, an avatar-sized blank holds the place: the words
 * "Loading..." there read as the page loading (issue 220). A session with a
 * user gets the profile menu; anything else the sign-in link.
 */
export function topBarAccount(
  status: 'loading' | 'authenticated' | 'unauthenticated',
  hasUser: boolean
): TopBarAccount {
  if (status === 'loading') return 'placeholder';
  return hasUser ? 'profile' : 'sign-in';
}

/**
 * Whether a back link can return to a page of this app. The Navigation API's
 * `canGoBack` counts only this site's entries, so a tab that came from
 * another site, or opened on a link, answers false; without that API the
 * history length is the best guess (it also counts other sites' pages).
 */
export function canGoBack(state: {
  navigationCanGoBack?: boolean;
  historyLength: number;
}): boolean {
  return state.navigationCanGoBack ?? state.historyLength > 1;
}

/**
 * {@link canGoBack} for the browser this runs in. Client only (the server
 * has no `window`): read it in an event handler, or as a client-only
 * `useSyncExternalStore` snapshot.
 */
export function browserCanGoBack(): boolean {
  const navigation = (window as { navigation?: { canGoBack?: boolean } })
    .navigation;
  return canGoBack({
    navigationCanGoBack: navigation?.canGoBack,
    historyLength: window.history.length,
  });
}

/** The place a back link's target is called in the top bar, else "Back". */
export function backLinkPlace(href: string): string {
  return DESKTOP_LINKS.find((link) => link.href === href)?.label ?? 'Back';
}

/**
 * A back link's text: "Back" when it will return to the previous page,
 * else the place it goes to ("Spending" for `/transactions`).
 */
export function backLinkLabel(href: string, canGoBack: boolean): string {
  return canGoBack ? 'Back' : backLinkPlace(href);
}

/**
 * The profile menu button's name: the avatar alone says nothing to a screen
 * reader (the photo's alt is only the name). Falls back to the email, then to
 * "Account menu" alone.
 */
export function accountMenuLabel(user: {
  name?: string | null;
  email?: string | null;
}): string {
  const who = user.name?.trim() || user.email?.trim();
  return who ? `Account menu, ${who}` : 'Account menu';
}

/**
 * How a jump on the page scrolls: at once when the phone asks for less
 * motion (WCAG 2.3.3), smoothly otherwise.
 */
export function scrollBehavior(reducedMotion: boolean): ScrollBehavior {
  return reducedMotion ? 'auto' : 'smooth';
}

/** Whether this browser asks for less motion; call it in an effect or handler. */
export function browserPrefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pages whose address carries a choice in its search part: a month, a
 * currency, or Spending's filters and week. Those last are client state read
 * from the address only when the page mounts, so a client navigation there
 * cleared the address and left the list filtered.
 */
const SEARCH_PART_PAGES = ['/dashboard', '/reports', '/transactions'];

/**
 * Whether a menu link must load its page in full: it leads to the page
 * already open, so the tap may change only the search part, which Next
 * 15.5's client router sometimes never shows (see `reportHref()`) and
 * Spending never reads again.
 */
export function needsFullLoad(pathname: string | null, href: string): boolean {
  return pathname === href && SEARCH_PART_PAGES.includes(href);
}
