import { parseBankFigure } from '@/lib/accounts/balance-check';

/**
 * The new-account form's balance as typed: empty is 0, and a leading minus is
 * money owed (a credit card). The bank check's reading otherwise: a comma or a
 * point, at most two decimals. Undefined when it is not an amount.
 */
export function parseOpeningBalance(text: string): number | undefined {
  return text.trim() === '' ? 0 : parseBankFigure(text);
}

export const OPENING_BALANCE_ERROR =
  'Type an amount like 120.50, with a minus for money owed';

/** The account page a new account opens on when it was created on a page. */
export const accountPath = (id: string): string =>
  `/accounts/${encodeURIComponent(id)}`;
