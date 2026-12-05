import { QuantityUnit } from '@/generated/prisma';
import { normalizeName } from '@/lib/shopping/names';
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
    .transform((value) => (value ? value : null)),
  ingredients: z
    .array(ingredient)
    .min(1, 'Add at least one ingredient')
    .max(100, 'At most 100 ingredients'),
});

export type RecipeInput = z.output<typeof recipeValidator>;
/** What a client sends to `POST /api/recipes` and `PUT /api/recipes/[id]`. */
export type RecipeRequestBody = z.input<typeof recipeValidator>;
export type RecipeIngredientInput = RecipeInput['ingredients'][number];
