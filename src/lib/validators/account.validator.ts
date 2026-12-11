import { FinancialAccountType } from '@/generated/prisma';
import { z } from 'zod';

const zFinancialAccountType = z.enum(FinancialAccountType);

/**
 * An account balance: negative allowed (credit cards, lines of credit), capped
 * well inside DECIMAL(14,2), whose overflow would fail the write with a 500.
 */
export const MAX_ACCOUNT_BALANCE = 1_000_000_000;
export const accountBalance = z
  .number()
  .min(-MAX_ACCOUNT_BALANCE, 'Balance cannot be below -1,000,000,000')
  .max(MAX_ACCOUNT_BALANCE, 'Balance cannot exceed 1,000,000,000');

/** Any name that is not blank ("N26" and "X" are fine), trimmed. */
const accountName = z.string().trim().min(1, 'Name is required');

const NEGATIVE_CASH = 'Cash and prepaid accounts cannot have negative balances';

/** Cash and prepaid accounts never go below zero by a hand-set balance. */
const cannotBeNegative = (type: FinancialAccountType | undefined) =>
  type === FinancialAccountType.CASH || type === FinancialAccountType.PREPAID;

export const createAccountValidator = z
  .object({
    name: accountName,
    balance: accountBalance,
    currency: z.string().min(1, 'Currency is required'),
    type: zFinancialAccountType,
  })
  .refine((data) => !cannotBeNegative(data.type) || data.balance >= 0, {
    message: NEGATIVE_CASH,
    path: ['balance'],
  });

const updateAccountShape = z.object({
  id: z.cuid('Invalid account ID format'),
  name: accountName.optional(),
  balance: accountBalance.optional(),
  currency: z.string().optional(),
  type: zFinancialAccountType.optional(),
});

export const updateAccountValidator = updateAccountShape.refine(
  (data) => {
    // Only validate if both balance and type are provided
    if (data.balance !== undefined && data.type !== undefined) {
      return !cannotBeNegative(data.type) || data.balance >= 0;
    }
    return true;
  },
  { message: NEGATIVE_CASH, path: ['balance'] }
);

/**
 * The edit form's check. The form always holds the balance and the type, so
 * the update validator would refuse renaming a cash account that entries
 * already took below zero; a negative balance is refused here only when the
 * balance or the type is being changed.
 */
export const editAccountFormValidator = (initial: {
  balance: number;
  type: FinancialAccountType;
}) =>
  updateAccountShape.superRefine((data, ctx) => {
    const balance = data.balance ?? initial.balance;
    const type = data.type ?? initial.type;
    const balanceChanged = balance !== initial.balance;
    const changed = balanceChanged || type !== initial.type;
    if (!changed || !cannotBeNegative(type) || balance >= 0) return;
    // On the field that changed: the edit form has no balance field (a
    // correction goes through the bank check), so a type change that would
    // leave cash below zero shows under the type, not on a missing field.
    ctx.addIssue({
      code: 'custom',
      message: NEGATIVE_CASH,
      path: [balanceChanged ? 'balance' : 'type'],
    });
  });

export type CreateAccountData = z.infer<typeof createAccountValidator>;
export type UpdateAccountData = z.infer<typeof updateAccountValidator>;
