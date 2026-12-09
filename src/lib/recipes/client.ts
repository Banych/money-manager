import type { RecipeJson } from '@/lib/queries/recipes';
import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { deleteListItem, ensureOk, json } from '@/lib/shopping/client';
import type {
  AddRecipeToListBody,
  RecipeRequestBody,
} from '@/lib/validators/recipe.validator';

const recipePath = (id: string) => `/api/recipes/${encodeURIComponent(id)}`;

/** Saves a new recipe; answers it whole. */
export async function createRecipeRequest(
  body: RecipeRequestBody
): Promise<RecipeJson> {
  const response = await fetch('/api/recipes', {
    method: 'POST',
    ...json(body),
  });
  return (await ensureOk(response)).json();
}

/** Replaces a recipe, ingredients and all; answers it as saved. */
export async function updateRecipeRequest(
  id: string,
  body: RecipeRequestBody
): Promise<RecipeJson> {
  const response = await fetch(recipePath(id), {
    method: 'PUT',
    ...json(body),
  });
  return (await ensureOk(response)).json();
}

/** Deletes a recipe; a 404 counts as done (the partner deleted it first). */
export async function deleteRecipeRequest(id: string): Promise<void> {
  const response = await fetch(recipePath(id), { method: 'DELETE' });
  if (response.status === 404) return;
  await ensureOk(response);
}

/**
 * Puts a recipe's ticked ingredients on the list; answers the list items,
 * also for a repeat of the same `clientId`s. No time limit, as for every
 * recipe write: a request cut off could still have gone through.
 */
export async function addRecipeToListRequest(
  recipeId: string,
  body: AddRecipeToListBody
): Promise<ShoppingListItemJson[]> {
  const response = await fetch(`${recipePath(recipeId)}/add-to-list`, {
    method: 'POST',
    ...json(body),
  });
  const { items } = await (await ensureOk(response)).json();
  return items;
}

/** What an Undo did: rows removed, and the ones that stay with why. */
export interface UndoResult {
  removed: number;
  kept: { name: string; reason: string }[];
}

/**
 * Takes the rows an add put on the list off it again, through the list's
 * own delete, so its rules hold: a row the partner ticked stays (409, it
 * is in their basket). A row already gone counts as removed. No time limit,
 * as for the add: a delete cut off could still have gone through, and would
 * be reported as staying.
 */
export async function undoRecipeAdd(
  items: Pick<ShoppingListItemJson, 'id' | 'kind'>[]
): Promise<UndoResult> {
  const results = await Promise.allSettled(
    items.map((item) => deleteListItem(item.id, { timeLimit: false }))
  );
  const kept = results.flatMap((result, index) =>
    result.status === 'fulfilled'
      ? []
      : [
          {
            name: items[index].kind.name,
            reason:
              result.reason instanceof Error
                ? result.reason.message
                : 'Request failed',
          },
        ]
  );
  return { removed: items.length - kept.length, kept };
}

/** "Removed 2 items. Onions stays: Ticked by your partner". */
export function undoMessage({ removed, kept }: UndoResult): string {
  const done = `Removed ${removed} ${removed === 1 ? 'item' : 'items'}`;
  if (kept.length === 0) return done;
  return `${done}. ${kept
    .map(({ name, reason }) => `${name} stays: ${reason}`)
    .join('; ')}`;
}
