import {
  addRecipeToListRequest,
  createRecipeRequest,
  deleteRecipeRequest,
  updateRecipeRequest,
} from '@/lib/recipes/client';
import { shoppingKeys } from '@/lib/shopping/client';
import type {
  AddRecipeToListBody,
  RecipeRequestBody,
} from '@/lib/validators/recipe.validator';
import { useMutation, useQueryClient } from '@tanstack/react-query';

/**
 * Saves the recipe form: a new recipe without `id`, a replace with it.
 * Errors are the caller's to show (the form keeps what was typed).
 */
export function useSaveRecipe(id?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: RecipeRequestBody) =>
      id === undefined
        ? createRecipeRequest(body)
        : updateRecipeRequest(id, body),
    // A save may have created kinds: the suggestions should offer them.
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shoppingKeys.allKinds() }),
  });
}

/** Deletes a recipe by id. */
export function useDeleteRecipe() {
  return useMutation({ mutationFn: deleteRecipeRequest });
}

/**
 * Puts a recipe's ticked ingredients on the list. Errors are the caller's
 * to show (the screen keeps what was chosen).
 */
export function useAddRecipeToList(recipeId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: AddRecipeToListBody) =>
      addRecipeToListRequest(recipeId, body),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shoppingKeys.list() }),
  });
}
