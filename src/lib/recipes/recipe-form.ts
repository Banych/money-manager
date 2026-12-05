import type { QuantityUnit } from '@/generated/prisma';
import type { RecipeJson, RecipeSummaryJson } from '@/lib/queries/recipes';
import type { KindSuggestion } from '@/lib/shopping/client';
import { parseQuantityInput } from '@/lib/shopping/list-view';
import { normalizeName } from '@/lib/shopping/names';
import type { RecipeRequestBody } from '@/lib/validators/recipe.validator';

/** One ingredient row of the recipe form, as typed. */
export interface IngredientDraft {
  /** React key, never sent. */
  key: string;
  /** Set by a pick or a saved recipe; cleared when the text changes. */
  kindId: string | null;
  /** The text in the kind field. */
  kindName: string;
  /** Sent only for a new kind (no `kindId`). */
  categoryId: string | null;
  quantityText: string;
  /** 'PCS' when there is no quantity. */
  unit: QuantityUnit;
  note: string;
}

/** The recipe form as typed. */
export interface RecipeDraft {
  name: string;
  servingsText: string;
  method: string;
  ingredients: IngredientDraft[];
}

const DEFAULT_SERVINGS = 2;
const MAX_SERVINGS = 50;

export function emptyIngredient(key: string): IngredientDraft {
  return {
    key,
    kindId: null,
    kindName: '',
    categoryId: null,
    quantityText: '',
    unit: 'PCS',
    note: '',
  };
}

/** A new recipe: 2 servings (recipes spec, flow 1) and one empty row. */
export function emptyRecipeDraft(newKey: () => string): RecipeDraft {
  return {
    name: '',
    servingsText: String(DEFAULT_SERVINGS),
    method: '',
    ingredients: [emptyIngredient(newKey())],
  };
}

/** The form of a saved recipe. */
export function recipeDraft(
  recipe: RecipeJson,
  newKey: () => string
): RecipeDraft {
  return {
    name: recipe.name,
    servingsText: String(recipe.servings),
    method: recipe.method ?? '',
    ingredients: recipe.ingredients.map((item) => ({
      key: newKey(),
      kindId: item.kindId,
      kindName: item.kindName,
      categoryId: item.categoryId,
      quantityText: item.quantity === null ? '' : String(item.quantity),
      unit: item.unit ?? 'PCS',
      note: item.note ?? '',
    })),
  };
}

/**
 * The kind field's text changed: a row that pointed at a kind stops pointing
 * at it (and drops that kind's category) unless the text is still that
 * kind's name, so "Onions" edited to "Onion" is sent as the typed name.
 */
export function renameIngredient(
  row: IngredientDraft,
  text: string
): IngredientDraft {
  if (text === row.kindName) return row;
  // A category chosen for a new kind stays while its name is corrected, as
  // in the list's add form; a picked kind's own category goes with it.
  if (row.kindId === null) return { ...row, kindName: text };
  return { ...row, kindName: text, kindId: null, categoryId: null };
}

/** A suggestion was tapped. */
export function pickIngredientKind(
  row: IngredientDraft,
  kind: KindSuggestion
): IngredientDraft {
  return {
    ...row,
    kindId: kind.id,
    kindName: kind.name,
    categoryId: kind.categoryId,
  };
}

/** Moves a row one place up (-1) or down (1); at an end, nothing moves. */
export function moveIngredient(
  rows: IngredientDraft[],
  index: number,
  delta: -1 | 1
): IngredientDraft[] {
  const target = index + delta;
  if (index < 0 || index >= rows.length || target < 0 || target >= rows.length)
    return rows;
  const next = [...rows];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export type RecipeFormResult =
  | { ok: true; body: RecipeRequestBody }
  | { ok: false; error: string };

const fail = (error: string): RecipeFormResult => ({ ok: false, error });

/**
 * What saving the form sends, or why it cannot be sent yet. Checks run in
 * order and the first failure wins: name, servings, each row top to bottom
 * (rows left blank are dropped), the same kind twice, at least one
 * ingredient. Length limits beyond these are left to the server's message.
 */
export function recipeFormBody(draft: RecipeDraft): RecipeFormResult {
  const name = normalizeName(draft.name);
  if (name === '') return fail('Give the recipe a name');

  const servingsText = draft.servingsText.trim();
  const servings = Number(servingsText);
  if (!/^\d+$/.test(servingsText) || servings < 1 || servings > MAX_SERVINGS)
    return fail('Servings must be a whole number from 1 to 50');

  const ingredients: RecipeRequestBody['ingredients'] = [];
  const seenIds = new Map<string, string>();
  const seenNames = new Map<string, string>();
  for (const [index, row] of draft.ingredients.entries()) {
    const kindName = normalizeName(row.kindName);
    const note = row.note.trim();
    const quantityText = row.quantityText.trim();
    if (kindName === '') {
      if (quantityText === '' && note === '') continue;
      return fail(`Ingredient ${index + 1} needs a name`);
    }
    const quantity = parseQuantityInput(quantityText);
    if (Number.isNaN(quantity)) return fail(`Check the amount of ${kindName}`);

    const lower = kindName.toLowerCase();
    const earlier =
      (row.kindId !== null ? seenIds.get(row.kindId) : undefined) ??
      seenNames.get(lower);
    if (earlier !== undefined) return fail(`${earlier} is in the recipe twice`);
    if (row.kindId !== null) seenIds.set(row.kindId, kindName);
    seenNames.set(lower, kindName);

    ingredients.push({
      ...(row.kindId !== null
        ? { kindId: row.kindId }
        : {
            kindName,
            ...(row.categoryId !== null ? { categoryId: row.categoryId } : {}),
          }),
      ...(quantity !== undefined ? { quantity, unit: row.unit } : {}),
      ...(note !== '' ? { note } : {}),
    });
  }
  if (ingredients.length === 0) return fail('Add at least one ingredient');

  return {
    ok: true,
    body: {
      name,
      servings,
      method: draft.method.trim() === '' ? null : draft.method,
      ingredients,
    },
  };
}

/** Recipes whose name holds the query, in any case; all for an empty one. */
export function filterRecipes(
  recipes: RecipeSummaryJson[],
  query: string
): RecipeSummaryJson[] {
  const wanted = normalizeName(query).toLowerCase();
  if (wanted === '') return recipes;
  return recipes.filter((recipe) =>
    normalizeName(recipe.name).toLowerCase().includes(wanted)
  );
}
