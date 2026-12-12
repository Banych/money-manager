import { pickDefaultAccountId } from '@/lib/transaction-entry';

/**
 * The finish dialog's rules (UI pass, batch 1 item 4). No `db` import: the
 * dialog is a client component.
 */

/**
 * The account "Paid from" starts on: the one the "+" form remembers on this
 * device, if it still exists, else the only account, else none ('').
 */
export const startAccountId = (
  accounts: { id: string }[],
  lastUsed?: string
): string => pickDefaultAccountId(accounts, undefined, lastUsed);

/** The amount field's label, with the chosen account's currency. */
export const amountPaidLabel = (currency?: string | null): string =>
  currency ? `Amount paid (${currency})` : 'Amount paid';

/** The payment mode the dialog acts on: without signal only "Log it now". */
export const effectiveFinishMode = (
  mode: 'log' | 'attach',
  online: boolean
): 'log' | 'attach' => (online ? mode : 'log');

export interface FinishState {
  /** The shop name after `normalizeName()`. */
  shopName: string;
  /** The mode picked; read through `effectiveFinishMode()`. */
  mode: 'log' | 'attach';
  online: boolean;
  /** Attach: the picked expense is still on the list. */
  expenseListed: boolean;
  /** Attach: the list has any expense to pick. */
  hasExpenses: boolean;
  accountId: string;
  amountText: string;
  amountValid: boolean;
  pending: boolean;
}

/**
 * Why "Finish trip" cannot be pressed yet, for the line under it; null when
 * it can, while it saves, and when the dialog already says it (no expense
 * to attach).
 */
export const finishBlockedReason = (state: FinishState): string | null => {
  if (state.pending) return null;
  if (state.shopName === '') return 'Type or pick the shop.';
  if (effectiveFinishMode(state.mode, state.online) === 'attach') {
    if (!state.hasExpenses) return null;
    return state.expenseListed ? null : 'Pick the expense this trip paid for.';
  }
  if (state.accountId === '') return 'Choose the account it was paid from.';
  if (state.amountText.trim() === '') return 'Type the amount paid.';
  if (!state.amountValid) {
    return 'Type the amount as a number above zero, at most 2 decimals.';
  }
  return null;
};
