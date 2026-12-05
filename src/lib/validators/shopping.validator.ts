import { QuantityUnit } from '@/generated/prisma';
import { createTransactionValidator } from '@/lib/validators/transaction.validator';
import { normalizeName } from '@/lib/shopping/names';
import { z } from 'zod';

const KIND_NAME_MESSAGE = 'Kind name must be 1 to 60 characters';
const CLIENT_ID_MESSAGE = 'Client id must be 1 to 64 characters';

/** An id a phone makes for a write, so a resend of it is recognised. */
export const clientId = z
  .string()
  .min(1, CLIENT_ID_MESSAGE)
  .max(64, CLIENT_ID_MESSAGE);

/** A name, normalised first, then 1 to 60 characters. */
export const kindName = z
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

/** A quantity: above zero, at most 100,000, at most 3 decimals. */
export const quantity = z
  .number()
  .positive('Quantity must be greater than zero')
  .max(100000, 'Quantity cannot exceed 100,000')
  .refine(hasAtMostThreeDecimals, 'At most 3 decimals');

/** A brand or product name: normalised, '' or blank is none (null). */
const productText = (label: string) =>
  z
    .string()
    .max(60, `${label} must be at most 60 characters`)
    .nullable()
    .transform((value) => {
      const normalized = value === null ? '' : normalizeName(value);
      return normalized === '' ? null : normalized;
    });

/**
 * A new shopping-list item: a kind (an existing one by id, or a name that is
 * found or created), and optionally a product, a quantity with its unit, and
 * a note. `clientId` is set by a phone that added the item offline, so a
 * resend is recognised (shopping spec, "Working without signal").
 */
export const createListItemValidator = z
  .object({
    clientId: clientId.optional(),
    kindId: z.string().min(1).optional(),
    kindName: kindName.optional(),
    categoryId: z.string().min(1).optional(),
    productId: z.string().min(1).optional(),
    // A product not known yet: found or created under the kind.
    brand: productText('Brand').optional(),
    name: productText('Name').optional(),
    quantity: quantity.optional(),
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
    if (item.productId !== undefined && (item.brand || item.name)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Pick a product or type a brand, not both',
      });
    }
  });

export type CreateListItemData = z.infer<typeof createListItemValidator>;
/** What a client sends to add an item, before the validator normalises it. */
export type CreateListItemInput = z.input<typeof createListItemValidator>;

/** Tick (`true`) or untick (`false`) a list item. */
export const tickListItemValidator = z.object({ checked: z.boolean() });

/** A kind's category: one of the household's, or null for none. */
export const kindCategoryValidator = z.object({
  categoryId: z.string().min(1).nullable(),
});

/** The prefix typed so far, for kind suggestions. */
export const kindSearchValidator = z.object({ q: kindName });

const SHOP_NAME_MESSAGE = 'Shop name must be 1 to 60 characters';

const tags = z
  .array(z.string().max(30, 'A tag must be at most 30 characters'))
  .max(10, 'At most 10 tags');

/** A price as typed on the receipt: 0 to 1,000,000 (rounded to cents on write). */
const price = z
  .number()
  .min(0, 'Price cannot be negative')
  .max(1000000, 'Price cannot exceed 1,000,000');

const { accountId, amount, date } = createTransactionValidator.shape;

/**
 * Finishing a trip: the shop (an existing one by id, or a name found or
 * created) and the payment, either an expense already logged to attach, or
 * one to log now under the add-transaction rules. `clientId` lets a phone
 * resend a finish made without signal.
 */
export const finishTripValidator = z
  .object({
    clientId: clientId.optional(),
    shopId: z.string().min(1).optional(),
    shopName: z
      .string()
      .transform(normalizeName)
      .pipe(z.string().min(1, SHOP_NAME_MESSAGE).max(60, SHOP_NAME_MESSAGE))
      .optional(),
    payment: z.discriminatedUnion('mode', [
      z.object({ mode: z.literal('attach'), transactionId: z.string().min(1) }),
      z.object({ mode: z.literal('log'), accountId, amount, date }),
    ]),
  })
  .superRefine((trip, ctx) => {
    if ((trip.shopId === undefined) === (trip.shopName === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Give a shop id or a shop name',
      });
    }
  });

export type FinishTripData = z.infer<typeof finishTripValidator>;
export type FinishTripInput = z.input<typeof finishTripValidator>;

/**
 * One receipt line's change, saved on its own. A missing field keeps its
 * value; null clears it. Brand and name are sent together (they pick the
 * product under the line's kind), as are quantity and unit.
 */
export const updateLineValidator = z
  .object({
    brand: productText('Brand').optional(),
    name: productText('Name').optional(),
    tags: tags.optional(),
    quantity: quantity.nullable().optional(),
    unit: z.enum(QuantityUnit).nullable().optional(),
    price: price.nullable().optional(),
  })
  .superRefine((line, ctx) => {
    if ((line.brand === undefined) !== (line.name === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Brand and name go together' });
    }
    if (
      (line.quantity === undefined) !== (line.unit === undefined) ||
      (line.quantity === null) !== (line.unit === null)
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Quantity and unit go together',
      });
    }
    if (Object.values(line).every((value) => value === undefined)) {
      ctx.addIssue({ code: 'custom', message: 'Nothing to change' });
    }
  });

export type UpdateLineData = z.infer<typeof updateLineValidator>;
export type UpdateLineInput = z.input<typeof updateLineValidator>;

/** A receipt line for something that was not on the list. */
export const addLineValidator = z
  .object({
    kindId: z.string().min(1).optional(),
    kindName: kindName.optional(),
    categoryId: z.string().min(1).optional(),
    brand: productText('Brand').optional(),
    name: productText('Name').optional(),
    tags: tags.optional(),
    quantity: quantity.optional(),
    unit: z.enum(QuantityUnit).optional(),
    price: price.optional(),
  })
  .superRefine((line, ctx) => {
    if ((line.kindId === undefined) === (line.kindName === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Give a kind id or a kind name',
      });
    }
    if (line.categoryId !== undefined && line.kindName === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: 'A category goes with a new kind name',
      });
    }
    if ((line.quantity === undefined) !== (line.unit === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Quantity and unit go together',
      });
    }
  });

export type AddLineData = z.infer<typeof addLineValidator>;
export type AddLineInput = z.input<typeof addLineValidator>;

/**
 * A product's tags, replacing the old ones: normalised, blanks dropped, each
 * once (any case); the limits count what is left.
 */
export const productTagsValidator = z.object({
  tags: z
    .array(z.string())
    .max(50, 'Too many tags')
    .transform((list) => {
      const seen = new Set<string>();
      const result: string[] = [];
      for (const raw of list) {
        const tag = normalizeName(raw);
        const key = tag.toLowerCase();
        if (tag === '' || seen.has(key)) continue;
        seen.add(key);
        result.push(tag);
      }
      return result;
    })
    .pipe(tags),
});
