import { formatMoney } from '@/lib/format-money';
import {
  pickDefaultAccountId,
  transactionAddedMessage,
} from '@/lib/transaction-entry';
import type { FinishTripInput } from '@/lib/validators/shopping.validator';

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

/** A trip the server had already, as it answers a resent finish. */
export interface StoredTripJson {
  shopName: string;
  /** Null once its expense was deleted. */
  payment: {
    transactionId: string;
    /** The trip logged this expense itself; false: it was attached. */
    logged: boolean;
    amount: number;
    account: { id: string; name: string; currency: string };
  } | null;
}

/** Whether the stored trip is the one that was sent just now. */
const sameAsSent = (
  sent: { shopName: string; payment: FinishTripInput['payment'] },
  stored: StoredTripJson
): boolean => {
  if (!stored.payment) return false;
  if (stored.shopName.toLowerCase() !== sent.shopName.toLowerCase()) {
    return false;
  }
  return sent.payment.mode === 'attach'
    ? sent.payment.transactionId === stored.payment.transactionId
    : stored.payment.logged &&
        sent.payment.accountId === stored.payment.account.id &&
        sent.payment.amount === stored.payment.amount;
};

/**
 * The toast after a finish. `stored` comes with a resend: an earlier try was
 * saved though it showed an error. When the trip differs from what was sent
 * now (changed in the dialog since, or the expense edited), the message says
 * what is stored.
 */
export const tripFinishedMessage = (
  sent: {
    shopName: string;
    payment: FinishTripInput['payment'];
    currency?: string;
  },
  stored?: StoredTripJson
): { message: string; description?: string } => {
  if (stored && !sameAsSent(sent, stored)) {
    const { payment, shopName } = stored;
    return payment
      ? {
          message: `Trip already saved: ${formatMoney(payment.amount, payment.account.currency)} from ${payment.account.name} at ${shopName}.`,
          description:
            'An earlier try had saved it; what you sent now was not kept.',
        }
      : {
          message: `Trip at ${shopName} already saved.`,
          description:
            'Its expense was deleted since, and no new one was logged.',
        };
  }
  return {
    message:
      sent.payment.mode === 'log'
        ? transactionAddedMessage('EXPENSE', sent.payment.amount, sent.currency)
        : 'Trip saved with the expense already logged.',
  };
};
