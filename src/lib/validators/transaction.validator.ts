import { TransactionType } from '@/generated/prisma';
import { z } from 'zod';

/**
 * How far past the server's clock a transaction date may be. The form sends
 * the device's "now", and a phone's clock can run ahead of the server's.
 */
export const FUTURE_DATE_TOLERANCE_MS = 5 * 60 * 1000;

const zTransactionType = z.enum(TransactionType);

export const createTransactionValidator = z.object({
  amount: z
    .number({
      error: (issue) =>
        issue.input === undefined
          ? 'Amount is required'
          : 'Amount must be a number',
    })
    .positive('Amount must be greater than zero')
    .max(1000000, 'Amount cannot exceed 1,000,000'),
  description: z
    .string()
    .min(1, 'Description must be at least 1 character')
    .or(z.literal('').transform(() => undefined))
    .optional(),
  type: zTransactionType,
  category: z
    .string()
    .min(1, 'Category must be at least 1 character')
    .or(z.literal('').transform(() => undefined))
    .optional(),
  date: z
    .string()
    .refine((date) => !isNaN(Date.parse(date)), {
      message: 'Date must be a valid date string',
    })
    .refine(
      (date) => Date.parse(date) <= Date.now() + FUTURE_DATE_TOLERANCE_MS,
      { message: 'Date cannot be in the future' }
    ),
  accountId: z.string().min(1, 'Account ID is required'),
});

export type CreateTransactionData = z.infer<typeof createTransactionValidator>;

export const editTransactionValidator = z.object({
  id: z.cuid('Invalid transaction ID format'),
  amount: z
    .number({ error: 'Amount must be a number' })
    .positive('Amount must be greater than zero')
    .max(1000000, 'Amount cannot exceed 1,000,000')
    .optional(),
  description: z
    .string()
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  type: zTransactionType.optional(),
  category: z
    .string()
    .transform((val) => (val === '' ? undefined : val))
    .optional(),
  date: z
    .string()
    .refine((date) => !isNaN(Date.parse(date)), {
      message: 'Date must be a valid date string',
    })
    .optional(),
});

export type EditTransactionData = z.infer<typeof editTransactionValidator>;
