# Recipes: recipe pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Pages to list, create, view, edit and delete the household's
recipes, on top of the recipe API that PR 1 shipped.

**Architecture:** Server pages under `src/app/shopping/recipes/` read
through `getRecipes()` / `getRecipe()` and `getProductCategories()`, and
hand plain JSON to client components in `src/components/recipes/`. Every
decision the form makes (draft from a recipe, the request body, row moves,
the list filter) lives in pure functions in `src/lib/recipes/recipe-form.ts`,
because Vitest runs in `node` and loads no JSX; the components only wire
state to those functions. The kind picker's rules move out of the list's
add form into `src/lib/shopping/kind-pick.ts`, so the ingredient row and
the add form share one tested copy. Writes go through fetch wrappers in
`src/lib/recipes/client.ts` and two `useMutation` hooks; after a save or a
delete the page navigates and calls `router.refresh()`.

**Tech Stack:** Next.js 15 App Router (server pages, client components),
React Query mutations, Radix/shadcn UI in `src/components/ui/`, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-recipes-design.md` (slice 2,
"Recipe pages"; flow 1, "Keeping recipes").

**Where this sits.** PR 2 of four. Branch `feat/recipes-pages`, cut from
`origin/master` at `77a6c6b`; this plan ships in the same PR. No schema
change and no new route: the API is PR 1's, already security-reviewed, so
this PR crosses no new trust boundary. "Add to list" on the view page is
slice 3 and is not built here.

## Global Constraints

- Pages live under `/shopping/recipes`: the list, `/new`, `/[id]` (view)
  and `/[id]/edit`. A "Recipes" link sits next to "Prices" on the shopping
  page; no bottom-bar tab (spec, flow 1).
- Signed out, every recipe page `redirect('/auth/signin')`, as the
  shopping pages do. A recipe id that is not the household's: `notFound()`.
- The list is alphabetical (the server's order) with a name filter.
- The form: name, servings (default 2), ingredient rows, method
  (optional). An ingredient picks a kind as the list's add form does
  (suggestions; a new kind asks its category, optional), then an optional
  quantity with `UNIT_OPTIONS` and `parseQuantityInput()`, and an optional
  note. Rows move up and down with buttons and can be removed.
- Limits are the validator's (`recipeValidator`): name 1–80 after
  `normalizeName()`, servings a whole number 1–50, method at most 5,000
  characters, note at most 200, 1–100 ingredients, one per kind. The form
  checks them before sending so the message names the row; the server's
  message is still shown for anything it refuses (409 name clash).
- Both partners edit any recipe; the last save wins (no version check).
- Delete asks to confirm and says the shopping list keeps its items.
- Quantities show through `formatQuantity()`; never `formatMoney()` or
  `toJsonMoney()`.
- Controls are 44px tall on phones (`h-11`, `min-h-11`), as the shopping
  pages are.
- Tests never touch a database; component files (`.tsx`) have no tests.
- The list's add form must behave exactly as before Task 1 (its tests and a
  look at the shopping page in the smoke run).

## Review Focus

1. A name that clashes with another recipe in another case ("chicken curry"):
   the server's 409 message reaches the toast and nothing typed is lost
   (Task 3: `createRecipeRequest` rejects with `ShoppingRequestError`
   carrying the server's message and status 409; the form only clears on
   success).
2. An amount typed with a comma ("0,5") is read; one with 4 decimals or 0
   blocks the save with a message naming that ingredient (Task 2).
3. The same kind twice, once picked and once typed in another case
   ("Onions" picked, "onions" typed): stopped before the request with a
   message naming it (Task 2).
4. A blank ingredient row left at the end is dropped, not an error; a form
   with only blank rows says "Add at least one ingredient" (Task 2).
5. Picking "Onions", then editing the text to "Onion": the row stops
   pointing at the "Onions" kind and sends the typed name (Task 2,
   `renameIngredient`).

---

### Task 1: Share the kind picker's rules

**Files:**

- Create: `src/lib/shopping/kind-pick.ts`
- Modify: `src/components/shopping/add-list-item-form.tsx` (use it; no
  behaviour change)
- Test: `src/tests/lib/shopping/kind-pick.test.ts`

**Interfaces:**

- Consumes: `KindSuggestion` (`src/lib/shopping/client.ts`), `normalizeName`.
- Produces:

  ```ts
  export interface KindPick {
    normalized: string; // normalizeName(name)
    kind: KindSuggestion | null; // picked ?? exact case-insensitive match
    isNewKind: boolean; // ask for a category
    visibleSuggestions: KindSuggestion[]; // at most 10
  }
  export function pickKind(args: {
    name: string;
    typed: string;
    picked: KindSuggestion | null;
    suggestions: KindSuggestion[];
    isFetching: boolean;
  }): KindPick;
  ```

  The rules are the ones now inline in `add-list-item-form.tsx`
  (`exactMatch`, `suggestionsSettled`, `isNewKind`, `visibleSuggestions`),
  moved, not changed.

- [ ] **Step 1: Write the failing tests:**
  - `treats an exact match in any case as the kind`: name `'milk'`,
    suggestions `[{ id: 'k1', name: 'Milk' }]` → `kind.id === 'k1'`,
    `isNewKind` false, `visibleSuggestions` empty.
  - `prefers the picked kind`.
  - `calls a name new only once the suggestions for exactly that text are in`:
    `typed !== name` → false; `isFetching` → false; settled with no match → true.
  - `never calls an empty name new` (`'   '`), with no suggestions shown.
  - `shows at most 10 suggestions, none once one is picked`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/shopping/kind-pick.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `pickKind` and switch the add form to it.
- [ ] **Step 4: Run** the new test and `yarn test src/tests/lib/shopping` → PASS.
- [ ] **Step 5: Commit** `refactor(shopping): share the kind picker rules`.

### Task 2: The recipe form's rules

**Files:**

- Modify: `src/lib/validators/recipe.validator.ts` (export
  `type RecipeRequestBody = z.input<typeof recipeValidator>`)
- Create: `src/lib/recipes/recipe-form.ts`
- Test: `src/tests/lib/recipes/recipe-form.test.ts`

**Interfaces:**

- Consumes: `RecipeJson`, `RecipeSummaryJson` (`src/lib/queries/recipes.ts`,
  import as types only); `parseQuantityInput` (`list-view.ts`); `normalizeName`;
  `KindSuggestion`.
- Produces:

  ```ts
  export interface IngredientDraft {
    key: string; // React key, never sent
    kindId: string | null; // set by a pick or a saved recipe
    kindName: string; // the text in the field
    categoryId: string | null; // only sent for a new kind
    quantityText: string;
    unit: QuantityUnit; // 'PCS' when none
    note: string;
  }
  export interface RecipeDraft {
    name: string;
    servingsText: string;
    method: string;
    ingredients: IngredientDraft[];
  }
  export function emptyIngredient(key: string): IngredientDraft;
  export function emptyRecipeDraft(newKey: () => string): RecipeDraft;
  export function recipeDraft(
    recipe: RecipeJson,
    newKey: () => string
  ): RecipeDraft;
  export function renameIngredient(
    row: IngredientDraft,
    text: string
  ): IngredientDraft;
  export function pickIngredientKind(
    row: IngredientDraft,
    kind: KindSuggestion
  ): IngredientDraft;
  export function moveIngredient(
    rows: IngredientDraft[],
    index: number,
    delta: -1 | 1
  ): IngredientDraft[];
  export type RecipeFormResult =
    | { ok: true; body: RecipeRequestBody }
    | { ok: false; error: string };
  export function recipeFormBody(draft: RecipeDraft): RecipeFormResult;
  export function filterRecipes(
    recipes: RecipeSummaryJson[],
    query: string
  ): RecipeSummaryJson[];
  ```

- [ ] **Step 1: Write the failing tests:**
  - `starts a new recipe with 2 servings and one empty row`.
  - `drafts a saved recipe`: `kindId`, `kindName`, `categoryId` kept;
    quantity `0.125` → `'0.125'`, `null` → `''` with unit `'PCS'`;
    note `null` → `''`; method `null` → `''`; servings `4` → `'4'`.
  - `renameIngredient drops the picked kind`: from `kindId 'k1'`,
    `kindName 'Onions'` to `'Onion'` → `kindId null`, `categoryId null`.
    Same text again (`'Onions'`) keeps `kindId`.
  - `pickIngredientKind` sets `kindId`, `kindName`, `categoryId` from the kind.
  - `moveIngredient` swaps neighbours; first row up and last row down return
    the rows unchanged.
  - `recipeFormBody`:
    - builds `{ name: 'Chicken curry', servings: 4, method: null, ingredients: [{ kindId: 'k1', quantity: 0.5, unit: 'KG' }, { kindName: 'Coconut milk', categoryId: 'c1', note: 'full fat' }] }`
      from a draft with `'  Chicken   curry '`, `'4'`, method `'   '`, the first
      row picked, the second typed new with a category; no `categoryId` key on a
      picked row, no `quantity`/`unit` keys without a quantity, notes trimmed.
    - reads `'0,5'` as `0.5`.
    - drops rows with a blank name, amount and note; only blank rows →
      `'Add at least one ingredient'`.
    - `'Ingredient 2 needs a name'` for a row with an amount or note but no name.
    - `'Check the amount of Rice'` for `'0'`, `'1.2345'` and `'abc'`.
    - `'Onions is in the recipe twice'` for a picked `Onions` (`k1`) and a
      typed `onions`, and for two rows with `kindId 'k1'`.
    - `'Give the recipe a name'` for a blank name; `'Servings must be a whole number from 1 to 50'`
      for `''`, `'0'`, `'51'`, `'2.5'`.
    - every body it returns passes `recipeValidator.parse` (assert on the
      first case).
  - `filterRecipes` matches anywhere in the name, ignoring case and extra
    spaces (`' CURRY '` finds "Chicken curry"); an empty query returns all, in
    the given order.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/recipe-form.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Checks in this order, first failure wins: name,
      servings, then rows top to bottom (blank rows dropped before numbering
      is decided: number by position in the form, 1-based), then duplicates,
      then "at least one". The validator's length limits beyond these are
      left to the server's message.
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add the recipe form rules`.

### Task 3: Fetch wrappers and mutation hooks

**Files:**

- Modify: `src/lib/shopping/client.ts` (export `ensureOk` and `json`, unchanged)
- Create: `src/lib/recipes/client.ts`
- Create: `src/hooks/useRecipes.ts`
- Test: `src/tests/lib/recipes/client.test.ts` (fetch stubbed as in
  `src/tests/lib/shopping/client.test.ts`)

**Interfaces:**

- Consumes: `RecipeRequestBody` (Task 2), `RecipeJson`, `ensureOk`,
  `ShoppingRequestError`, `shoppingKeys`.
- Produces:

  - `createRecipeRequest(body: RecipeRequestBody): Promise<RecipeJson>` → `POST /api/recipes`
  - `updateRecipeRequest(id: string, body: RecipeRequestBody): Promise<RecipeJson>` → `PUT /api/recipes/<encoded id>`
  - `deleteRecipeRequest(id: string): Promise<void>` → `DELETE`; 404 counts as done
  - `useSaveRecipe(id?: string)`: a mutation of `RecipeRequestBody` → `RecipeJson`
    (create without `id`, update with it); on success invalidates
    `shoppingKeys.allKinds()` (a save may create kinds). Errors are left to the
    caller (the form toasts them).
  - `useDeleteRecipe()`: a mutation of the id.

- [ ] **Step 1: Write the failing tests:** each wrapper's URL, method,
      JSON body and headers; a 409 `{ error: 'A recipe with this name already exists' }`
      rejects with `ShoppingRequestError` of that message and status 409; a
      400 with `details.fieldErrors` rejects with the first field message;
      delete resolves on 204 and on 404, rejects on 500; an id with `/` is
      encoded.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/client.test.ts` → FAIL.
- [ ] **Step 3: Implement** the wrappers on `ensureOk` and `json`, and the
      two hooks (no tests: hooks need React).
- [ ] **Step 4: Run** the test and `yarn test src/tests/lib/shopping/client.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add recipe requests and hooks`.

### Task 4: The recipe list and its link

**Files:**

- Create: `src/app/shopping/recipes/page.tsx` (server)
- Create: `src/components/recipes/recipe-list-client.tsx`
- Modify: `src/components/shopping/shopping-page-client.tsx` (a "Recipes"
  link after "Prices", same classes)

**Interfaces:**

- Consumes: `getRecipes(householdId)`, `filterRecipes` (Task 2).
- Produces: `<RecipeListClient recipes={RecipeSummaryJson[]} />`.

- [ ] **Step 1: Page**, shaped like `src/app/shopping/prices/page.tsx`
      ("← Shopping list" back link, `h1` "Recipes"), with a "New recipe"
      link to `/shopping/recipes/new` (a 44px button-styled `Link`, not a
      `Button` inside a `Link`).
- [ ] **Step 2: List client**: a filter `Input` (`aria-label="Filter recipes"`,
      shown only when there are recipes), then one link per recipe to
      `/shopping/recipes/<id>` showing the name and "Serves N · M ingredients"
      ("1 ingredient" singular). Empty household: "No recipes yet." A filter with no match: "No recipe matches “…”."
- [ ] **Step 3: Run** `yarn type-check` → exit 0.
- [ ] **Step 4: Commit** `feat(recipes): list recipes`.

### Task 5: The form, new and edit

**Files:**

- Create: `src/components/recipes/recipe-form.tsx`
- Create: `src/components/recipes/ingredient-row.tsx`
- Create: `src/app/shopping/recipes/new/page.tsx`
- Create: `src/app/shopping/recipes/[id]/edit/page.tsx`

**Interfaces:**

- Consumes: Task 1 `pickKind`; Task 2 draft functions and `recipeFormBody`;
  Task 3 `useSaveRecipe`; `useKindSuggestions` (`src/hooks/useShoppingList.ts`),
  `useDebouncedValue` (`@mantine/hooks`, 200 ms as the add form),
  `UNIT_OPTIONS`, `getProductCategories`, `getRecipe`.
- Produces:

  - `<RecipeForm categories={ProductCategoryJson[]} recipe?={RecipeJson} />`
  - `<IngredientRow row index count categories onChange(row) onMove(delta) onRemove() />`

- [ ] **Step 1: Ingredient row.** The kind field calls `renameIngredient` on
      typing and `pickIngredientKind` on a suggestion tap; suggestions and
      the "Category for the new item" select follow `pickKind` with
      `picked` = the row's kind when `kindId` is set. Then quantity
      (`inputMode="decimal"`, `aria-invalid` when `parseQuantityInput` gives
      NaN) and unit select on one line, note below. Up, down and remove are
      44px icon buttons with labels "Move <name or 'ingredient N'> up" etc.;
      up is disabled on the first row, down on the last, remove when it is
      the only row.
- [ ] **Step 2: Form.** State is a `RecipeDraft` from `recipeDraft()` or
      `emptyRecipeDraft()` (`crypto.randomUUID` for keys). Fields: name
      (`maxLength={80}`), servings (`inputMode="numeric"`), the rows, "Add
      ingredient" (appends `emptyIngredient` and focuses its kind field),
      method (`textarea`, `maxLength={5000}`, optional), Save. On Save:
      `recipeFormBody`; `ok: false` → `toast.error(error)` and nothing is
      sent; else `useSaveRecipe(recipe?.id).mutate(body)`, on success
      `toast.success('Recipe saved.')`, `router.push('/shopping/recipes/<id>')`
      and `router.refresh()`; on error `toast.error(error.message)`, the
      draft untouched. Save is disabled while pending.
- [ ] **Step 3: Pages.** `new`: session check, `getProductCategories`,
      heading "New recipe", back link to `/shopping/recipes`. `[id]/edit`:
      session check, `getRecipe` or `notFound()`, heading "Edit <name>",
      back link to the recipe.
- [ ] **Step 4: Run** `yarn type-check` → exit 0.
- [ ] **Step 5: Commit** `feat(recipes): add the recipe form`.

### Task 6: The recipe view and delete

**Files:**

- Create: `src/app/shopping/recipes/[id]/page.tsx` (server)
- Create: `src/components/recipes/delete-recipe-button.tsx`

**Interfaces:**

- Consumes: `getRecipe`, `formatQuantity`, Task 3 `useDeleteRecipe`,
  `src/components/ui/alert-dialog.tsx` (as
  `src/components/transactions/delete-transaction-button.tsx` uses it).
- Produces: `<DeleteRecipeButton id name />`.

- [ ] **Step 1: View page**: session check, `getRecipe` or `notFound()`.
      Back link to `/shopping/recipes`, the name, "Serves N", the
      ingredients in order (kind name, `formatQuantity` when there is one,
      the note in grey), the method when there is one
      (`whitespace-pre-wrap`), an "Edit" link to `/shopping/recipes/<id>/edit`
      and the delete button.
- [ ] **Step 2: Delete button**: an alert dialog titled "Delete <name>?",
      text "Items already on the shopping list stay there.", actions
      "Cancel" and "Delete". On success a toast "Deleted <name>",
      `router.push('/shopping/recipes')`, `router.refresh()`; on error
      `toast.error(error.message)`.
- [ ] **Step 3: Run** `yarn type-check` → exit 0.
- [ ] **Step 4: Commit** `feat(recipes): show and delete a recipe`.

### Task 7: Verify, smoke on nonprod, docs

- [ ] **Step 1: Checks**, in parallel: `yarn lint`, `yarn format:check`,
      `yarn test`; then `yarn type-check` and `yarn build` one after the
      other. Each exits 0; report the counts from each run.
- [ ] **Step 2: Smoke on `yarn dev`** against `nonprod` with a minted
      cookie (no browser on the phone; memory `phone-setup.md`): create a
      recipe through `POST /api/recipes`; then `GET` `/shopping/recipes`
      (200, the name in the HTML), `/shopping/recipes/new` (200),
      `/shopping/recipes/<id>` and `/<id>/edit` (200, the ingredients in the
      HTML), `/shopping/recipes/does-not-exist` (404), `/shopping` (200, a
      link to `/shopping/recipes`); without the cookie, `/shopping/recipes`
      redirects to `/auth/signin`. Delete the recipe and any kind it created
      that nothing else uses.
- [ ] **Step 3: Browser checks owed.** A "Recipes pages (PR <n>)" section in
      `docs/browser-checks.md`: create with a picked kind, a new kind with a
      category, an amount with a comma; reorder and remove rows; the 409 on a
      name in another case keeps the form; edit; delete with confirm; the
      add form on `/shopping` still suggests kinds and asks a new one's
      category; on a phone, every control is reachable above the bottom bar.
- [ ] **Step 4: Docs.** `CLAUDE.md` **Recipes**: the pages, components,
      `recipe-form.ts`, `kind-pick.ts` (shared with the list's add form),
      `src/lib/recipes/client.ts` and `src/hooks/useRecipes.ts`. Spec status
      line: "slice 2 built". `docs/parking-lot.md`: one row each for PR 1's
      four deferred review minors (a refused save can leave new kinds
      behind; `POST /api/recipes` can answer 201 with `null` if the partner
      deletes it in between; a method of only spaces is stored as is through
      the API — the form now trims it; the list order follows the database
      collation, unchecked). Commit `docs(recipes): map the recipe pages`.
- [ ] **Step 5: Whole-branch review** (`task-reviewer-capable`), then the PR
      text for Vlad: milestone Family M2, the labels of the recipes issue
      (#128), assigned to Vlad, no `Closes #128` (slices 3 and 4 follow).
