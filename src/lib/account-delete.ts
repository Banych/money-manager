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

/**
 * The account's name must be typed before deleting it only when the account
 * has entries: they are deleted with it (`onDelete: Cascade`). An empty
 * account goes on one tap.
 */
export function needsTypedName(entryCount: number): boolean {
  return entryCount > 0;
}

/** Whether the dialog's Delete can be pressed. */
export function canConfirmDelete(
  entryCount: number,
  typed: string,
  accountName: string
): boolean {
  return !needsTypedName(entryCount) || typed.trim() === accountName.trim();
}

/** What the delete dialog says will go: the account and its entries. */
export function deleteAccountWarning(
  accountName: string,
  entryCount: number
): string {
  if (entryCount === 0) {
    return `${accountName} has no entries. Deleting it cannot be undone.`;
  }
  const entries =
    entryCount === 1 ? 'its 1 entry' : `its ${entryCount} entries`;
  return `Deleting ${accountName} removes ${entries}. This cannot be undone.`;
}
