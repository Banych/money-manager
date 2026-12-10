/**
 * Sign-out for a browser that may hold the offline queues (shopping
 * changes and money entries). They are cleared so a shared browser keeps
 * no item names or amounts for the next person, but only once the sign-out
 * went through, and waiting changes are dropped only after a confirm.
 */

export type SignOutSteps = {
  /** Changes still waiting or failed in the offline queues. */
  waiting: () => number;
  confirm: (message: string) => boolean;
  /** next-auth's `signOut({ callbackUrl, redirect: false })`. */
  signOut: () => Promise<{ url: string }>;
  clear: () => void;
  navigate: (url: string) => void;
  failed: () => void;
};

export type SignOutResult = 'cancelled' | 'signed-out' | 'failed';

export function waitingChangesMessage(waiting: number): string {
  const one = waiting === 1;
  return `${waiting} ${one ? 'change' : 'changes'} made without signal ${one ? 'has' : 'have'} not been sent yet. Sign out and drop ${one ? 'it' : 'them'}?`;
}

/**
 * Whether next-auth refused the sign-out. Its `signOut()` resolves even then:
 * a request whose CSRF token did not verify (the token fetch got no answer,
 * or the cookie expired) is answered 200 with `{ url: '<api>/signout?csrf=true' }`
 * and no cookie cleared (next-auth 4.24.15, `core/index.js`). A sign-out that
 * went through answers with the callback URL after the `redirect` callback,
 * which is never the sign-out route.
 */
export function signOutRefused(url: string): boolean {
  try {
    const parsed = new URL(url, 'http://placeholder.invalid');
    return (
      parsed.pathname.endsWith('/signout') &&
      parsed.searchParams.get('csrf') === 'true'
    );
  } catch {
    return true;
  }
}

export async function signOutAndClear(
  steps: SignOutSteps
): Promise<SignOutResult> {
  const waiting = steps.waiting();
  if (waiting > 0 && !steps.confirm(waitingChangesMessage(waiting))) {
    return 'cancelled';
  }
  let url: string;
  try {
    ({ url } = await steps.signOut());
  } catch {
    steps.failed();
    return 'failed';
  }
  if (typeof url !== 'string' || signOutRefused(url)) {
    steps.failed();
    return 'failed';
  }
  steps.clear();
  steps.navigate(url);
  return 'signed-out';
}
