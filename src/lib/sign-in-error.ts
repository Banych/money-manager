/**
 * The message the sign-in page shows for next-auth's `error` query
 * parameter. `authConfig.pages.error` sends every sign-in error to that page;
 * `AccessDenied` is the `signIn` callback refusing the account.
 */
export const signInErrorMessage = (error: string | null): string | null => {
  if (!error) {
    return null;
  }
  if (error === 'AccessDenied') {
    return 'This Google account is not allowed to use this app.';
  }
  return 'Sign-in did not work. Try again.';
};
