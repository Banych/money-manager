/**
 * The people allowed to use the app: `ALLOWED_EMAILS`, a comma-separated
 * list of email addresses. Both sides are trimmed and lowercased; empty
 * entries are dropped. Unset or empty means nobody is allowed (fail closed).
 *
 * Read from `process.env` on every call, so removing an address takes effect
 * on the next request after a deploy, and a test can set it.
 */
export const isAllowedEmail = (email: string | null | undefined): boolean => {
  const wanted = email?.trim().toLowerCase();
  if (!wanted) {
    return false;
  }
  return (process.env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean)
    .includes(wanted);
};
