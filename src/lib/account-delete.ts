/**
 * The text to show when `DELETE /api/accounts/[id]` fails. Its 409 means the
 * balance is not zero (the body's `error` is the code `NonZeroBalance`,
 * never shown as it is).
 */
export function accountDeleteError(status: number, body: unknown): string {
  if (status === 409) return 'Balance must be zero before deletion.';
  const error =
    body && typeof body === 'object' && 'error' in body ? body.error : null;
  return typeof error === 'string' && error
    ? error
    : 'Failed to delete account';
}
