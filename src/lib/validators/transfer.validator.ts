import { z } from 'zod';
import { clientId } from '@/lib/validators/client-id';
import {
  amountSchema,
  pastTransactionDate,
} from '@/lib/validators/transaction.validator';

const NOTE_MAX = 200;
const noteTooLong = `A note can be at most ${NOTE_MAX} characters`;

/**
 * A new transfer (transfers spec, API). `receivedAmount` is what arrives
 * on the other account: required across currencies, and when given in one
 * currency it must equal `amount` (checked against the accounts' currencies
 * under their locks, not here). `clientId` is the id the phone made for this
 * transfer: a resend carrying it is answered with the stored one.
 */
export const createTransferValidator = z
  .object({
    fromAccountId: z.string().min(1, 'Pick the account the money leaves'),
    toAccountId: z.string().min(1, 'Pick the account the money goes to'),
    amount: amountSchema,
    receivedAmount: amountSchema.optional(),
    date: pastTransactionDate,
    description: z
      .string()
      .max(NOTE_MAX, noteTooLong)
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
    clientId: clientId.optional(),
  })
  .refine((data) => data.fromAccountId !== data.toAccountId, {
    message: 'Pick two different accounts',
    path: ['toAccountId'],
  });

export type CreateTransferInput = z.infer<typeof createTransferValidator>;

/**
 * A transfer edit: a missing field keeps its value; an empty or null note
 * clears it. The accounts are fixed once saved (the spec's third call).
 */
export const editTransferValidator = z.object({
  amount: amountSchema.optional(),
  receivedAmount: amountSchema.optional(),
  date: pastTransactionDate.optional(),
  description: z
    .string()
    .max(NOTE_MAX, noteTooLong)
    .nullable()
    .transform((value) => (value === '' ? null : value))
    .optional(),
});

export type EditTransferInput = z.infer<typeof editTransferValidator>;
