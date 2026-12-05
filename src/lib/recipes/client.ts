import type { RecipeJson } from '@/lib/queries/recipes';
import { ensureOk, json } from '@/lib/shopping/client';
import type { RecipeRequestBody } from '@/lib/validators/recipe.validator';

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
