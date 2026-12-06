import type { QuantityUnit } from '@/generated/prisma';
import type { RecipeJson } from '@/lib/queries/recipes';
import { parseQuantityInput } from '@/lib/shopping/list-view';
import type { AddRecipeToListBody } from '@/lib/validators/recipe.validator';

/** One ingredient on the add-to-list screen. */
export interface AddRowDraft {
  /** Made once per screen, so a second tap or a retry adds nothing twice. */
  clientId: string;
  kindId: string;
  kindName: string;
  ticked: boolean;
  /** The recipe's amount, for the recipe's servings. */
  recipeQuantity: number | null;
  quantityText: string;
  /** The recipe's unit, 'PCS' when it has none. */
  unit: QuantityUnit;
  /** The amount or unit was changed by hand: servings no longer scale it. */
  edited: boolean;
}

export interface AddToListDraft {
  recipeServings: number;
  servingsText: string;
  rows: AddRowDraft[];
}

const SMALLEST_QUANTITY = 0.001;

/** Every ingredient ticked at the recipe's amounts (recipes spec, flow 2). */
export function addToListDraft(
  recipe: RecipeJson,
  newClientId: () => string
): AddToListDraft {
  return {
    recipeServings: recipe.servings,
    servingsText: String(recipe.servings),
    rows: recipe.ingredients.map((item) => ({
      clientId: newClientId(),
      kindId: item.kindId,
      kindName: item.kindName,
      ticked: true,
      recipeQuantity: item.quantity,
      quantityText: item.quantity === null ? '' : String(item.quantity),
      unit: item.unit ?? 'PCS',
      edited: false,
    })),
  };
}

/**
 * `quantity` for `to` servings instead of `from`, rounded to 3 decimals
 * and never below 0.001, so an amount never scales away to nothing.
 */
export function scaleQuantity(
  quantity: number,
  from: number,
  to: number
): number {
  const scaled = Math.round(((quantity * to) / from) * 1000) / 1000;
  return Math.max(scaled, SMALLEST_QUANTITY);
}

/** Servings as typed: a whole number from 1 to 50, else null. */
const parseServings = (text: string) => {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value >= 1 && value <= 50 ? value : null;
};

/**
 * Stores the servings text and, when it is a whole number from 1 to 50,
 * scales every amount not edited by hand; a row without a recipe amount
 * stays as it is.
 */
export function setServings(
  draft: AddToListDraft,
  text: string
): AddToListDraft {
  const servings = parseServings(text);
  if (servings === null) return { ...draft, servingsText: text };
  return {
    ...draft,
    servingsText: text,
    rows: draft.rows.map((row) =>
      row.edited || row.recipeQuantity === null
        ? row
        : {
            ...row,
            quantityText: String(
              scaleQuantity(row.recipeQuantity, draft.recipeServings, servings)
            ),
          }
    ),
  };
}

/** A hand edit of one row's amount or unit. */
export function editRow(
  draft: AddToListDraft,
  index: number,
  patch: { quantityText?: string; unit?: QuantityUnit }
): AddToListDraft {
  return {
    ...draft,
    rows: draft.rows.map((row, i) =>
      i === index ? { ...row, ...patch, edited: true } : row
    ),
  };
}

/**
 * Whether the row shows its unit: only once an amount is typed, so an
 * ingredient without one shows no unit. An unreadable amount keeps it, so
 * the person sees what they are fixing.
 */
export function showsUnit(row: Pick<AddRowDraft, 'quantityText'>): boolean {
  return row.quantityText.trim() !== '';
}

/** Ticks or unticks one row. */
export function toggleRow(
  draft: AddToListDraft,
  index: number
): AddToListDraft {
  return {
    ...draft,
    rows: draft.rows.map((row, i) =>
      i === index ? { ...row, ticked: !row.ticked } : row
    ),
  };
}

export type AddToListResult =
  | { ok: true; body: AddRecipeToListBody; count: number }
  | { ok: false; error: string };

/**
 * The request for the ticked rows, or the first reason it cannot be sent:
 * an amount the server would refuse (named by its ingredient), or nothing
 * ticked. An unticked row's amount is not checked.
 */
export function addToListBody(draft: AddToListDraft): AddToListResult {
  const items: AddRecipeToListBody['items'] = [];
  for (const row of draft.rows) {
    if (!row.ticked) continue;
    const quantity = parseQuantityInput(row.quantityText);
    if (Number.isNaN(quantity)) {
      return { ok: false, error: `Check the amount of ${row.kindName}` };
    }
    items.push({
      clientId: row.clientId,
      kindId: row.kindId,
      ...(quantity === undefined ? {} : { quantity, unit: row.unit }),
    });
  }
  if (items.length === 0) {
    return { ok: false, error: 'Tick at least one item' };
  }
  return { ok: true, body: { items }, count: items.length };
}

/** The toast after an add: "Added 3 items from Chicken curry". */
export function addedMessage(count: number, recipeName: string): string {
  return `Added ${count} ${count === 1 ? 'item' : 'items'} from ${recipeName}`;
}
