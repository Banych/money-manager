import { QuantityUnit } from '@/generated/prisma';
import { normalizeName } from '@/lib/shopping/names';
import { z } from 'zod';

const KIND_NAME_MESSAGE = 'Kind name must be 1 to 60 characters';
const CLIENT_ID_MESSAGE = 'Client id must be 1 to 64 characters';

/** A name, normalised first, then 1 to 60 characters. */
const kindName = z
  .string()
  .transform(normalizeName)
  .pipe(z.string().min(1, KIND_NAME_MESSAGE).max(60, KIND_NAME_MESSAGE));

/**
 * Whether a quantity has at most 3 decimals, with a tolerance for binary
 * floats that grows with the value (1.005 * 1000 is 1004.9999999999999, and
 * 16392.33 * 1000 is off by more than 1e-9).
 */
const hasAtMostThreeDecimals = (value: number) => {
  const thousandths = value * 1000;
  return (
    Math.abs(Math.round(thousandths) - thousandths) <
    1e-9 * Math.max(1, Math.abs(thousandths))
  );
};

/**
 * A new shopping-list item: a kind (an existing one by id, or a name that is
 * found or created), and optionally a product, a quantity with its unit, and
 * a note. `clientId` is set by a phone that added the item offline, so a
 * resend is recognised (shopping spec, "Working without signal").
 */
export const createListItemValidator = z
  .object({
    clientId: z
      .string()
      .min(1, CLIENT_ID_MESSAGE)
      .max(64, CLIENT_ID_MESSAGE)
      .optional(),
    kindId: z.string().min(1).optional(),
    kindName: kindName.optional(),
    categoryId: z.string().min(1).optional(),
    productId: z.string().min(1).optional(),
    quantity: z
      .number()
      .positive('Quantity must be greater than zero')
      .max(100000, 'Quantity cannot exceed 100,000')
      .refine(hasAtMostThreeDecimals, 'At most 3 decimals')
      .optional(),
    unit: z.enum(QuantityUnit).optional(),
    note: z
      .string()
      .max(200, 'Note must be at most 200 characters')
      .transform((value) => (value === '' ? undefined : value))
      .optional(),
  })
  .superRefine((item, ctx) => {
    if ((item.kindId === undefined) === (item.kindName === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Give a kind id or a kind name',
      });
    }
    if ((item.quantity === undefined) !== (item.unit === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Quantity and unit go together',
      });
    }
    if (item.categoryId !== undefined && item.kindName === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'A category goes with a new kind name',
      });
    }
  });

export type CreateListItemData = z.infer<typeof createListItemValidator>;
/** What a client sends to add an item, before the validator normalises it. */
export type CreateListItemInput = z.input<typeof createListItemValidator>;

/** Tick (`true`) or untick (`false`) a list item. */
export const tickListItemValidator = z.object({ checked: z.boolean() });

/** The prefix typed so far, for kind suggestions. */
export const kindSearchValidator = z.object({ q: kindName });
