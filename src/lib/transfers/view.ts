import type { TransferJson } from '@/lib/queries/transfers';
import { amountInputText, parseEditAmountInput } from '@/lib/transaction-entry';

/**
 * The transfer screens' rules (transfers spec, Screens), kept out of the
 * components so Vitest can test them. Imports no `db`: client code uses it.
 */

/** The transfer a transaction row is a side of, read with both relations' ids. */
export function transferIdOf(row: {
  transferOut?: { id: string } | null;
  transferIn?: { id: string } | null;
}): string | null {
  return row.transferOut?.id ?? row.transferIn?.id ?? null;
}

/** "To Savings", "From Bank", or the deleted-account wording. */
export function transferSideTitle(transfer: {
  direction: 'out' | 'in';
  otherAccountName: string | null;
}): string {
  const other = transfer.otherAccountName ?? 'a deleted account';
  return transfer.direction === 'out' ? `To ${other}` : `From ${other}`;
}

/** The transfer edit form's fields, as typed text. */
export interface TransferEditDraft {
  amount: string;
  /** The amount received; null unless the two currencies differ. */
  received: string | null;
  /** ISO */
  date: string;
  note: string;
}

/** Whether the edit asks for the amount received (both sides, two currencies). */
export function asksReceived(transfer: TransferJson): boolean {
  return Boolean(
    transfer.out &&
    transfer.in &&
    transfer.out.currency !== transfer.in.currency
  );
}

/**
 * The form's starting values. The amount is the amount sent; on a half
 * transfer it is the side left's (the server applies `amount` to it).
 */
export function transferEditDraft(transfer: TransferJson): TransferEditDraft {
  const first = transfer.out ?? transfer.in;
  return {
    amount: first ? amountInputText(first.amount) : '',
    received:
      asksReceived(transfer) && transfer.in
        ? amountInputText(transfer.in.amount)
        : null,
    date: transfer.date,
    note: transfer.description ?? '',
  };
}

export interface TransferEditBody {
  amount: number;
  receivedAmount?: number;
  date: string;
  description: string | null;
}

const validAmount = (text: string) => {
  const amount = parseEditAmountInput(text);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
};

/** `PUT /api/transfers/[id]`'s body, or the sentence that stops it. */
export function transferEditBody(
  draft: TransferEditDraft
):
  | { body: TransferEditBody; error?: undefined }
  | { body?: undefined; error: string } {
  const amount = validAmount(draft.amount);
  if (amount === null) return { error: 'Enter the amount, like 12.50' };
  const body: TransferEditBody = {
    amount,
    date: draft.date,
    description: draft.note.trim() || null,
  };
  if (draft.received !== null) {
    const received = validAmount(draft.received);
    if (received === null) {
      return { error: 'Enter the amount received, like 12.50' };
    }
    body.receivedAmount = received;
  }
  return { body };
}

/** The first field message of a refused body (`details.fieldErrors`). */
function fieldError(body: unknown): string | null {
  const details =
    body && typeof body === 'object' && 'details' in body
      ? (body as { details?: { fieldErrors?: Record<string, unknown> } })
          .details
      : undefined;
  for (const messages of Object.values(details?.fieldErrors ?? {})) {
    if (Array.isArray(messages) && typeof messages[0] === 'string') {
      return messages[0];
    }
  }
  return null;
}

const NOT_SAVED = 'The transfer could not be saved.';

/**
 * No answer to a new transfer, or a server error (which can follow a saved
 * one): a resend with the same id is safe.
 */
export const TRANSFER_NO_ANSWER_MESSAGE =
  'The server did not confirm the transfer. It may have been saved. Tap Move money again without changing anything: it will not be saved twice.';

/**
 * The toast for a transfer that failed after its form closed, where there is
 * nothing left to tap again: entered anew, it would get a new id.
 */
export function transferFailedMessage(message: string): string {
  if (message === TRANSFER_NO_ANSWER_MESSAGE) {
    return 'The server did not confirm the transfer. It may have been saved: check the account before you add it again.';
  }
  return message === NOT_SAVED ? message : `Transfer not saved. ${message}`;
}

/** What to show when a transfer request fails. */
export function transferErrorMessage(status: number, body: unknown): string {
  const error =
    body && typeof body === 'object' && 'error' in body ? body.error : null;
  if (status === 409 && error === 'TransferChanged') {
    return 'An account of this transfer was deleted meanwhile. Reload and try again.';
  }
  if (status === 404) {
    return error === 'Account not found'
      ? 'One of the accounts no longer exists.'
      : 'This transfer no longer exists.';
  }
  const field = fieldError(body);
  if (status === 400 && field) return field;
  if (status === 400 && typeof error === 'string' && error !== 'Invalid data') {
    return error;
  }
  return NOT_SAVED;
}
