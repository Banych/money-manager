import type { FinancialAccountType } from '@/generated/prisma';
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

/**
 * What the edit form sends: never a balance. A correction goes through the
 * bank check's "Set the balance", which asks first and records the check
 * (ruled 2026-12-11).
 */
export function editAccountBody(data: {
  id: string;
  name?: string;
  currency?: string;
  type?: FinancialAccountType;
  balance?: number;
}): {
  id: string;
  name?: string;
  currency?: string;
  type?: FinancialAccountType;
} {
  const { id, name, currency, type } = data;
  return { id, name, currency, type };
}

/** The account page a new account opens on when it was created on a page. */
export const accountPath = (id: string): string =>
  `/accounts/${encodeURIComponent(id)}`;
