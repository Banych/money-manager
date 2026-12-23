const ENTRIES_CHANGED = 'The entries on this account have changed.';

/**
 * The account's entries are not the number the delete dialog showed, so
 * nothing was deleted; `entryCount` is the number now.
 */
export class AccountEntriesChangedError extends Error {
  constructor(readonly entryCount: number) {
    super(`${ENTRIES_CHANGED} Check what will be deleted and confirm again.`);
    this.name = 'AccountEntriesChangedError';
  }
}

/**
 * The text to show when `DELETE /api/accounts/[id]` fails. A 409's `error`
 * is a code (`NonZeroBalance`, `EntriesChanged`), never shown as it is.
 */
export function accountDeleteError(status: number, body: unknown): string {
  const error =
    body && typeof body === 'object' && 'error' in body ? body.error : null;
  if (status === 409) {
    if (error === 'NonZeroBalance') {
      return 'Balance must be zero before deletion.';
    }
    if (error === 'EntriesChanged') {
      return `${ENTRIES_CHANGED} Reload the page and try again.`;
    }
    return 'Failed to delete account';
  }
  return typeof error === 'string' && error
    ? error
    : 'Failed to delete account';
}

/** The error to throw for a failed delete: typed when the count changed. */
export function accountDeleteFailure(status: number, body: unknown): Error {
  if (
    status === 409 &&
    body &&
    typeof body === 'object' &&
    'error' in body &&
    body.error === 'EntriesChanged' &&
    'entryCount' in body &&
    typeof body.entryCount === 'number'
  ) {
    return new AccountEntriesChangedError(body.entryCount);
  }
  return new Error(accountDeleteError(status, body));
}

/**
 * The `entries` query value of the delete: how many entries the dialog
 * showed. Null when it is missing or not a whole number.
 */
export function parseShownEntries(value: string | null): number | null {
  return value !== null && /^\d{1,9}$/.test(value) ? Number(value) : null;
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
