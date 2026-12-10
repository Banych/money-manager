import { TransactionType } from '@/generated/prisma';
import { isCalendarDay, weekStart } from '@/lib/time-zone';
import { z } from 'zod';

export const transactionQuerySchema = z.object({
  page: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .refine((v) => v === undefined || v > 0, 'page must be > 0'),
  limit: z
    .string()
    .optional()
    .transform((v) => (v ? parseInt(v, 10) : undefined))
    .refine(
      (v) => v === undefined || (v > 0 && v <= 100),
      'limit must be 1-100'
    ),
  type: z.enum(TransactionType).optional(),
  category: z.string().min(1).optional(),
  // Entries with no category (the monthly report's "No category" rows).
  // Its own parameter: a category is free text, so no category value is
  // safe to reserve. Only `1`; a list given `category` too ignores it.
  uncategorized: z
    .literal('1')
    .optional()
    .transform((v) => (v ? (true as const) : undefined)),
  // The account's currency, matched exactly as stored; the monthly report's
  // links set it, since its totals are per currency. Not narrowed to ISO
  // codes: the account validators store any non-empty string, and a link
  // for such an account must still filter.
  currency: z.string().min(1).max(16).optional(),
  search: z.string().min(1).optional(),
  // One account's entries (the account page); the household check still
  // applies, so another household's id lists nothing.
  accountId: z.string().min(1).max(64).optional(),
  from: z
    .string()
    .optional()
    .refine((v) => !v || !isNaN(Date.parse(v)), 'from must be valid date')
    .transform((v) => (v ? new Date(v) : undefined)),
  to: z
    .string()
    .optional()
    .refine((v) => !v || !isNaN(Date.parse(v)), 'to must be valid date')
    .transform((v) => (v ? new Date(v) : undefined)),
});

export type TransactionQueryParams = z.infer<typeof transactionQuerySchema>;

const requiredDate = (name: string) =>
  z
    .string({ error: `${name} is required` })
    .refine((v) => !isNaN(Date.parse(v)), `${name} must be valid date`)
    .transform((v) => new Date(v));

export const transactionTotalsQuerySchema = z
  .object({ from: requiredDate('from'), to: requiredDate('to') })
  .refine(({ from, to }) => from <= to, {
    message: 'from must not be after to',
    path: ['to'],
  });

export type TransactionTotalsQueryParams = z.infer<
  typeof transactionTotalsQuerySchema
>;

/**
 * The Spending week strip's query: the list's filters (no paging) and any
 * day of the week as `YYYY-MM-DD`, read as that week's Monday.
 */
export const transactionWeekQuerySchema = transactionQuerySchema
  .omit({ page: true, limit: true, accountId: true })
  .extend({
    week: z
      .string({ error: 'week is required' })
      .refine(isCalendarDay, 'week must be a YYYY-MM-DD day')
      .transform(weekStart),
  });
