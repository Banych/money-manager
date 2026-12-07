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

export const createAccountValidator = z
  .object({
    name: z.string().min(3, 'Name must be at least 3 characters long'),
    balance: accountBalance,
    currency: z.string().min(1, 'Currency is required'),
    type: zFinancialAccountType,
  })
  .refine(
    (data) => {
      // Validate balance constraints based on account type
      if (
        data.type === FinancialAccountType.CASH ||
        data.type === FinancialAccountType.PREPAID
      ) {
        return data.balance >= 0;
      }
      return true; // Other account types can have negative balances
    },
    {
      message: 'Cash and prepaid accounts cannot have negative balances',
      path: ['balance'],
    }
  );

export const updateAccountValidator = z
  .object({
    id: z.cuid('Invalid account ID format'),
    name: z
      .string()
      .min(3, 'Name must be at least 3 characters long')
      .optional(),
    balance: accountBalance.optional(),
    currency: z.string().optional(),
    type: zFinancialAccountType.optional(),
  })
  .refine(
    (data) => {
      // Only validate if both balance and type are provided
      if (data.balance !== undefined && data.type !== undefined) {
        if (
          data.type === FinancialAccountType.CASH ||
          data.type === FinancialAccountType.PREPAID
        ) {
          return data.balance >= 0;
        }
      }
      return true;
    },
    {
      message: 'Cash and prepaid accounts cannot have negative balances',
      path: ['balance'],
    }
  );

export type CreateAccountData = z.infer<typeof createAccountValidator>;
export type UpdateAccountData = z.infer<typeof updateAccountValidator>;
