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
 * Whether a back link can return to the previous page: with only the page
 * itself in the history (opened from a link, a new tab, the installed app's
 * first screen), going back would leave the app.
 */
export function canGoBack(historyLength: number): boolean {
  return historyLength > 1;
}
