import { QuantityUnit } from '@/generated/prisma';
import { normalizeName } from '@/lib/shopping/names';
import { clientId } from '@/lib/validators/client-id';
import { kindName, quantity } from '@/lib/validators/shopping.validator';
import { z } from 'zod';

const RECIPE_NAME_MESSAGE = 'Recipe name must be 1 to 80 characters';

/**
 * One ingredient: a kind (an existing one by id, or a name found or created,
 * with a category for a new one), and optionally a quantity with its unit and
 * a note ("finely chopped").
 */
const ingredient = z
  .object({
    kindId: z.string().min(1).optional(),
    kindName: kindName.optional(),
    categoryId: z.string().min(1).optional(),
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
        message: 'Give a quantity with its unit',
      });
    }
  });

/**
 * A whole recipe, for a create or a replace (recipes spec, flow 1): a name,
 * servings, an optional method ('' is none) and 1 to 100 ingredients.
 */
export const recipeValidator = z.object({
  name: z
    .string()
    .transform(normalizeName)
    .pipe(z.string().min(1, RECIPE_NAME_MESSAGE).max(80, RECIPE_NAME_MESSAGE)),
  servings: z
    .number()
    .int('Servings must be a whole number')
    .min(1, 'Servings must be 1 to 50')
    .max(50, 'Servings must be 1 to 50'),
  method: z
    .string()
    .max(5000, 'Method must be at most 5,000 characters')
    .nullish()
    // Only spaces is no method, as the form sends it.
    .transform((value) => (value?.trim() ? value : null)),
  ingredients: z
    .array(ingredient)
    .min(1, 'Add at least one ingredient')
    .max(100, 'At most 100 ingredients'),
});

export type RecipeInput = z.output<typeof recipeValidator>;
/** What a client sends to `POST /api/recipes` and `PUT /api/recipes/[id]`. */
export type RecipeRequestBody = z.input<typeof recipeValidator>;
export type RecipeIngredientInput = RecipeInput['ingredients'][number];

/** One row the add-to-list screen sends: a kind and its amount, if any. */
const addRow = z
  .object({
    clientId,
    kindId: z.string().min(1),
    quantity: quantity.optional(),
    unit: z.enum(QuantityUnit).optional(),
  })
  .superRefine((row, ctx) => {
    if ((row.quantity === undefined) !== (row.unit === undefined)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Give a quantity with its unit',
      });
    }
  });

const hasRepeats = (values: string[]) => new Set(values).size !== values.length;

/**
 * Adding a dish to the list (recipes spec, flow 2): the ticked
 * ingredients, each with a `clientId` so a repeat adds nothing twice.
 */
export const addRecipeToListValidator = z.object({
  items: z
    .array(addRow)
    .min(1, 'Tick at least one item')
    .max(100, 'At most 100 items')
    .superRefine((rows, ctx) => {
      if (hasRepeats(rows.map((row) => row.kindId))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Each kind can be added once',
        });
      }
      if (hasRepeats(rows.map((row) => row.clientId))) {
        ctx.addIssue({
          code: 'custom',
          message: 'Each row needs its own client id',
        });
      }
    }),
});

export type AddRecipeToListInput = z.output<typeof addRecipeToListValidator>;
/** What a client sends to `POST /api/recipes/[id]/add-to-list`. */
export type AddRecipeToListBody = z.input<typeof addRecipeToListValidator>;
