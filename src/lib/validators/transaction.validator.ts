import { TransactionType } from '@/generated/prisma';
import { clientId } from '@/lib/validators/client-id';
import { z } from 'zod';

/**
 * How far past the server's clock a transaction date may be. The form sends
 * the device's "now", and a phone's clock can run ahead of the server's.
 */
export const FUTURE_DATE_TOLERANCE_MS = 5 * 60 * 1000;

/**
 * An ISO timestamp with `Z` or an offset. A date without one would be read in
 * the server's timezone (UTC on Vercel), shifting it by the user's offset.
 */
const transactionDate = z.iso.datetime({
  offset: true,
  error: 'Date must be an ISO date-time with a timezone',
});

/** A transaction date no later than the server's clock plus the tolerance. */
export const pastTransactionDate = transactionDate.refine(
  (date) => Date.parse(date) <= Date.now() + FUTURE_DATE_TOLERANCE_MS,
  { message: 'Date cannot be in the future' }
);

/**
 * An edit's optional text field: missing keeps the stored value, while an
 * empty string or null clears it (null is what the route writes).
 */
const clearableText = z
  .string()
  .nullable()
  .transform((val) => (val === '' ? null : val))
  .optional();

const zTransactionType = z.enum(TransactionType);

/**
 * The smallest amount: the server rounds amounts to cents before writing, so
 * anything below a cent would be stored as zero.
 */
const MIN_AMOUNT = 0.01;

/**
 * A refused or empty amount: the forms read "1,234" or "12.345" as more than
 * two decimals, so the message says what is allowed rather than "not a
 * number". It also reads right for an emptied edit field (NaN as well).
 */
export const AMOUNT_FORMAT_MESSAGE =
  'Enter an amount like 12.50, with at most two decimals';

/** A new entry's amount; a transfer's amounts follow the same rules. */
export const amountSchema = z
  .number({
    error: (issue) =>
      issue.input === undefined ? 'Amount is required' : AMOUNT_FORMAT_MESSAGE,
  })
  .positive('Amount must be greater than zero')
  .min(MIN_AMOUNT, 'Amount must be at least 0.01')
  .max(1000000, 'Amount cannot exceed 1,000,000');

export const createTransactionValidator = z.object({
  amount: amountSchema,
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
  date: pastTransactionDate,
  accountId: z.string().min(1, 'Account ID is required'),
  // Made once per entry by the phone, so a resend of the same entry is
  // answered with the stored one (transaction clientId spec).
  clientId: clientId.optional(),
});

export type CreateTransactionData = z.infer<typeof createTransactionValidator>;

export const editTransactionValidator = z.object({
  id: z.cuid('Invalid transaction ID format'),
  amount: z
    .number({ error: AMOUNT_FORMAT_MESSAGE })
    .positive('Amount must be greater than zero')
    .min(MIN_AMOUNT, 'Amount must be at least 0.01')
    .max(1000000, 'Amount cannot exceed 1,000,000')
    .optional(),
  description: clearableText,
  type: zTransactionType.optional(),
  category: clearableText,
  date: pastTransactionDate.optional(),
  accountId: z.string().min(1, 'Account ID is required').optional(),
});

export type EditTransactionData = z.infer<typeof editTransactionValidator>;
/** The edit form's values, before the validator turns '' into null. */
export type EditTransactionInput = z.input<typeof editTransactionValidator>;
