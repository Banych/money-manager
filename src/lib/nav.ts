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

/** {@link canGoBack} for the browser this runs in; call it in an event handler. */
export function browserCanGoBack(): boolean {
  const navigation = (window as { navigation?: { canGoBack?: boolean } })
    .navigation;
  return canGoBack({
    navigationCanGoBack: navigation?.canGoBack,
    historyLength: window.history.length,
  });
}
