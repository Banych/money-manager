# Recipes

Spec: `docs/superpowers/specs/2026-12-04-recipes-design.md`.
Paths are relative to the repository root.

- Tables (migration `20261205120000_recipes`): `Recipe` (household, name,
  servings, optional method) → `RecipeIngredient` (a kind, optional
  quantity and unit, note, position; one per kind). Recipe names are unique
  per household case-insensitively through `Recipe_householdId_name_ci_key`,
  an expression index in the migration's SQL only, like the shopping names.
- `ShoppingListItem` gained `recipeId` (the dish it was added for, cleared
  when the recipe is deleted) and `purchaseLineId` (the receipt line it
  went into, set by `finishTrip()` for every new trip; several rows can
  share one line). The old one-row link, `PurchaseLine.listItemId`, is
  dropped (`20261206120000_drop_purchase_line_list_item`).
- Writes in `src/lib/recipes/recipes.ts` (`createRecipe()`,
  `replaceRecipe()`, `deleteRecipe()`): the name check and kinds
  (`findOrCreateKind()`) run on `db` first, then one `db.$transaction`; a
  `P2002` that ends it is a 409. Every refusal the request itself can
  meet (a foreign kind, category or recipe, the same kind twice) is
  checked before the first kind is created (`findKindByName()` looks names
  up without creating), so it leaves no new kind behind. Still possible: a
  recipe deleted or a name taken mid-save, or two names Postgres folds
  alike and JavaScript's `toLowerCase()` does not (the check after the
  creates catches those, with the kind left). Reads in `src/lib/queries/recipes.ts`,
  input in `src/lib/validators/recipe.validator.ts`. Routes
  `/api/recipes` (GET, POST) and `/api/recipes/[id]` (GET, PUT with the
  whole recipe, DELETE → 204), errors through `handleShoppingError()`.
- Pages under `/shopping/recipes` (the Recipes tab of the shopping
  page): the list with a name filter, `/new`, `/[id]` (view, delete with a
  confirm) and `/[id]/edit`, server pages over `getRecipes()` /
  `getRecipe()`. Components in `src/components/recipes/` (the form and its
  ingredient row); every rule they apply (drafts, the request body, the
  same kind twice, blank rows, row moves, the filter) is a plain function in
  `src/lib/recipes/recipe-form.ts`, since Vitest has no DOM to run them in
  (markup alone can be checked with `renderToStaticMarkup` in a `.test.ts`,
  as `src/tests/components/signin-states.test.ts` does; interaction cannot:
  no Testing Library). The
  kind picker's rules are `pickKind()` (`src/lib/shopping/kind-pick.ts`),
  shared with the list's add form. Requests in `src/lib/recipes/client.ts`
  (no offline queue, no time limit), mutations in `src/hooks/useRecipes.ts`.
- Add to list (spec flow 2): `/shopping/recipes/[id]/add` (the "Add to
  list" button on the recipe page) → `src/components/recipes/add-to-list-client.tsx`;
  servings scaling, hand edits, ticks, whether a row shows its unit
  (`showsUnit()`: not while the amount is blank) and the body are plain functions in
  `src/lib/recipes/add-to-list-form.ts`. `POST /api/recipes/[id]/add-to-list`
  (`addRecipeToList()`, `src/lib/recipes/add-to-list.ts`) takes
  `{ items: [{ clientId, kindId, quantity?, unit? }] }` and writes the rows
  with `recipeId` in one `createMany`; `clientId`s the household already has
  are answered as stored (200, 201 when anything was added), and the screen
  makes them once, so a second tap adds nothing. Undo
  (`undoRecipeAdd()`) deletes each row through
  `DELETE /api/shopping/items/[id]`, so the partner's tick stays (409).
