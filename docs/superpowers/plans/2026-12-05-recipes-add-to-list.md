# Recipes: add a dish to the list, and a seeded nonprod — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** From a recipe's page, a short screen puts the dish's ingredients
on the shopping list in one request, safe against a double tap, with Undo;
and a re-runnable seed keeps `nonprod` stocked with accounts,
transactions, kinds, list items and recipes for checks.

**Architecture:** `POST /api/recipes/[id]/add-to-list` validates a list
of rows (each with a `clientId`), checks the recipe and kinds against the
household, and inserts the missing rows with one `createMany` (one
statement, so all or nothing); a repeat of the same `clientId`s answers
the stored rows. The screen is a page under the recipe, its rules
(servings scaling, hand edits, ticks, the request body, the toast text)
pure functions in `src/lib/recipes/add-to-list-form.ts`, as the recipe
form's are. Undo reuses the list's own `DELETE /api/shopping/items/[id]`
per row, so its partner rule is the one already shipped. The seed is
TypeScript in `src/lib/seed/`, reusing `findOrCreateKind()`,
`createRecipe()`/`replaceRecipe()` and `recomputeAccountBalance()`,
run by `yarn seed:nonprod` through jiti; a guard reads the database only
from `.env` and refuses any string whose fingerprint is not a known
`nonprod` one.

**Tech Stack:** Next.js 15 App Router, Prisma 6 on Postgres, React Query,
zod 4, Vitest, jiti 2 (runner only).

**Spec:** `docs/superpowers/specs/2026-12-04-recipes-design.md` (slice 3,
"Add to list"; flow 2, "Adding a dish to the list"; "Constraints"). The
seed has no spec: Vlad's ask of 2026-12-05 (memory `nonprod-seed-data`),
designed here.

**Where this sits.** PR 3 of four. Branch `feat/recipes-add-to-list`, cut
from `origin/master` at `3924e1d`; this plan ships in the same PR. No
schema change (`ShoppingListItem.recipeId` came with slice 1). One new
API route, so a `security-reviewer` pass runs before the PR, besides the
whole-branch `task-reviewer-capable` review. The merged line on the list
is slice 4: rows added here show as ordinary list items until then.

## Global Constraints

- The screen: every ingredient starts ticked; a servings field (the
  recipe's servings to start) scales every quantity by
  `new / recipe servings`, rounded to 3 decimals; an amount edited by hand
  stays as typed when servings change afterwards; an ingredient without a
  quantity stays without one unless one is typed. Nothing here edits the
  recipe (spec, flow 2).
- "Add N items" creates one `ShoppingListItem` per ticked ingredient:
  `recipeId`, the kind, the quantity and unit as shown, no product, no
  note, `addedById` the current user, in one request and one database
  statement. A repeat with the same `clientId`s adds nothing (spec).
- No check against what is already on the list (spec: merging is slice 4).
- The toast says what was added and offers Undo; Undo deletes those rows
  through the list's delete, so a row the partner ticked stays (409,
  "Ticked by your partner") and the toast says which.
- No offline queue and no time limit on the add (recipes rule since PR 2).
- Every route answers 401 without a session and 404 for another
  household's recipe or kind; errors go through `handleShoppingError()`.
- Quantities are not money: limits from `quantity` in
  `shopping.validator.ts` (above 0, at most 100,000, 3 decimals), out
  through `toShoppingListItemJson()`, shown with `formatQuantity()`.
- Controls are 44px tall on phones (`h-11`, `min-h-11`).
- The seed never writes outside `nonprod`: the database comes from
  `.env` only, and the run refuses a string whose fingerprint is not
  listed (Task 6). It deletes nothing that is not its own and never
  touches `prod`. Its first run on `nonprod` is announced before it
  starts (`CLAUDE.md`, "Two databases").
- Tests never touch a database; `.tsx` files have no tests.

## Review Focus

1. A double tap on "Add", or a retry after a lost answer: the same
   `clientId`s go again and the list gets each row once; the second
   answer is 200 with the stored rows (Task 1, Task 3: `clientId`s are made
   once per screen, not per tap).
2. Servings changed after a hand edit, and back: the edited amount stays;
   the others follow; a tiny amount scaled down never becomes 0 (floor
   0.001); servings typed as `''`, `'0'` or `'2.5'` leave every amount
   as it was (Task 3).
3. A scaled amount over 100,000 (50 servings of a large recipe amount):
   blocked before the request with a message naming the ingredient
   (Task 3).
4. Undo after the partner ticked one of the rows, or after a row was
   already deleted: the others go, the ticked one stays and is named, the
   deleted one counts as removed (Task 4).
5. The recipe deleted by the partner while the screen is open: 404 "Recipe
   not found", also when it goes between the check and the insert (foreign
   key, P2003); nothing is added (Task 1).

---

### Task 1: The add-to-list write

**Files:**

- Modify: `src/lib/validators/shopping.validator.ts` (export the
  `clientId` schema now inline in `createListItemValidator` and
  `finishTripValidator` as `clientId`; both use it, no behaviour change)
- Modify: `src/lib/validators/recipe.validator.ts` (add the validator)
- Create: `src/lib/recipes/add-to-list.ts`
- Test: `src/tests/lib/recipes/add-to-list.test.ts`, and cases in
  `src/tests/lib/recipes/recipe.validator.test.ts` if it exists, else in
  the new test file

**Interfaces:**

- Consumes: `quantity`, `clientId` (`shopping.validator.ts`),
  `shoppingListItemInclude`, `ShoppingListItemRow`
  (`src/lib/queries/shopping.ts`), `isUniqueViolation`,
  `ShoppingNotFoundError` (`src/lib/shopping/errors.ts`).
- Produces:

  ```ts
  // recipe.validator.ts
  export const addRecipeToListValidator: z.ZodType; // { items: AddRecipeRowInput[] }
  export type AddRecipeToListInput = z.output<typeof addRecipeToListValidator>;
  export type AddRecipeToListBody = z.input<typeof addRecipeToListValidator>;
  // one row: { clientId: string; kindId: string; quantity?: number; unit?: QuantityUnit }

  // src/lib/recipes/add-to-list.ts
  export async function addRecipeToList(
    client: PrismaClient,
    householdId: string,
    userId: string,
    recipeId: string,
    input: AddRecipeToListInput
  ): Promise<{ rows: ShoppingListItemRow[]; created: boolean }>; // rows in request order
  ```

- [ ] **Step 1: Write the failing tests.**
  - Validator: `items` 1–100 (`[]` → `'Tick at least one item'`, 101 →
    `'At most 100 items'`); quantity without unit → `'Give a quantity with its unit'`;
    the same `kindId` twice → `'Each kind can be added once'`; the same
    `clientId` twice → `'Each row needs its own client id'`; a clientId of
    65 characters refused.
  - `addRecipeToList`, with a fake client as `recipes.test.ts` builds one
    (`recipe.findFirst`, `productKind.findMany`,
    `shoppingListItem.findMany`, `shoppingListItem.createMany`):
    - `answers 404 for a recipe outside the household`: `recipe.findFirst`
      called with `{ where: { id: 'r1', householdId: 'h' }, select: { id: true } }`,
      resolves null → rejects `new ShoppingNotFoundError('Recipe not found')`;
      nothing created.
    - `answers 404 for a kind outside the household`: `productKind.findMany`
      with `{ where: { id: { in: ['k1', 'k2'] }, householdId: 'h' }, select: { id: true } }`
      returns one → `'Kind not found'`.
    - `creates every row with the recipe, kind, amount and author`:
      `createMany` gets `{ data: [{ householdId: 'h', addedById: 'u', recipeId: 'r1', kindId: 'k1', quantity: 1, unit: 'KG', clientId: 'c1' }, { …, kindId: 'k2', quantity: null, unit: null, clientId: 'c2' }] }`;
      no `productId`, no `note`; then rows read back with
      `include: shoppingListItemInclude` and returned in request order
      (read-back resolves them reversed); `created: true`.
    - `answers the stored rows for a repeat`: `findMany` by
      `{ householdId: 'h', clientId: { in: ['c1', 'c2'] } }` finds both →
      no `createMany`, `created: false`.
    - `creates only the rows not stored yet`: one found → `createMany`
      with the other only; `created: true`.
    - `reads again after a concurrent repeat won the insert`: `createMany`
      rejects with P2002, the re-read finds both → `created: false`; if the
      re-read still misses one, the P2002 is rethrown.
    - `answers 404 when the recipe goes before the insert`: `createMany`
      rejects with a `PrismaClientKnownRequestError` code `'P2003'` →
      `'Recipe not found'`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/add-to-list.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement.** Order: recipe check, kind check, stored rows
      by `clientId`, `createMany` of the missing ones on `client` (no
      `$transaction`: one statement is atomic, and the P2002 re-read
      needs a live connection, `CLAUDE.md` Shopping), read back. Prisma
      takes a number for the `Decimal` quantity, as the list's POST does.
- [ ] **Step 4: Run** the test and `yarn test src/tests/lib/shopping src/tests/api/shopping.items.route.test.ts src/tests/api/shopping.trips.route.test.ts` → PASS (the `clientId` move).
- [ ] **Step 5: Commit** `feat(recipes): add a recipe's rows to the list`.

### Task 2: The route

**Files:**

- Create: `src/app/api/recipes/[id]/add-to-list/route.ts`
- Test: `src/tests/api/recipes.add-to-list.route.test.ts` (shaped like
  `recipes.id.route.test.ts`: `getAuthSession`, `@/lib/db` and
  `addRecipeToList` mocked)

**Interfaces:**

- Consumes: Task 1 `addRecipeToList`, `addRecipeToListValidator`;
  `toShoppingListItemJson`; `readJsonBody`, `invalidJson`,
  `unauthorized`, `handleShoppingError`.
- Produces: `POST /api/recipes/[id]/add-to-list` → `201 { items: ShoppingListItemJson[] }`
  when anything was created, `200` with the same body for a repeat.

- [ ] **Step 1: Write the failing tests:** 401 signed out (nothing
      called); 400 `'Invalid JSON in request body'`; 400 with the
      validator's details for `{ items: [] }`; 201 and the items as JSON
      (rows built so `toShoppingListItemJson` runs, `quantity` a
      `Prisma.Decimal('0.5')` → `0.5`), with `addRecipeToList` called as
      `(db, 'h', 'u', 'r1', parsed)`; 200 when `created` is false; 404 from
      `ShoppingNotFoundError('Recipe not found')`; 500 `'Internal Server Error'`
      for any other error.
- [ ] **Step 2: Run** `yarn test src/tests/api/recipes.add-to-list.route.test.ts` → FAIL.
- [ ] **Step 3: Implement** in the shape of `src/app/api/recipes/[id]/route.ts`'s PUT.
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add the add-to-list route`.

### Task 3: The screen's rules

**Files:**

- Create: `src/lib/recipes/add-to-list-form.ts`
- Test: `src/tests/lib/recipes/add-to-list-form.test.ts`

**Interfaces:**

- Consumes: `RecipeJson` (type only), `parseQuantityInput`,
  `MAX_QUANTITY` (`list-view.ts`), Task 1 `AddRecipeToListBody`.
- Produces:

  ```ts
  export interface AddRowDraft {
    clientId: string; // made once, kept across taps
    kindId: string;
    kindName: string;
    ticked: boolean;
    recipeQuantity: number | null; // for the recipe's servings
    quantityText: string;
    unit: QuantityUnit; // the recipe's, 'PCS' when none
    edited: boolean; // amount or unit changed by hand
  }
  export interface AddToListDraft {
    recipeServings: number;
    servingsText: string;
    rows: AddRowDraft[];
  }
  export function addToListDraft(
    recipe: RecipeJson,
    newClientId: () => string
  ): AddToListDraft;
  export function scaleQuantity(
    quantity: number,
    from: number,
    to: number
  ): number;
  export function setServings(
    draft: AddToListDraft,
    text: string
  ): AddToListDraft;
  export function editRow(
    draft: AddToListDraft,
    index: number,
    patch: { quantityText?: string; unit?: QuantityUnit }
  ): AddToListDraft;
  export function toggleRow(
    draft: AddToListDraft,
    index: number
  ): AddToListDraft;
  export type AddToListResult =
    | { ok: true; body: AddRecipeToListBody; count: number }
    | { ok: false; error: string };
  export function addToListBody(draft: AddToListDraft): AddToListResult;
  export function addedMessage(count: number, recipeName: string): string;
  ```

- [ ] **Step 1: Write the failing tests:**
  - `starts with every ingredient ticked at the recipe's amounts`: 0.5 KG →
    `'0.5'`, `'KG'`; no quantity → `''`, `'PCS'`; servings text `'2'`;
    one `clientId` per row from `newClientId`.
  - `scaleQuantity`: `(0.5, 2, 4)` → `1`; `(1, 3, 1)` → `0.333`;
    `(0.001, 50, 1)` → `0.001` (never 0).
  - `setServings` `'4'` doubles unedited rows (`'1'`), leaves an
    edited row's text and a row without a quantity (`''`) alone; `''`,
    `'0'`, `'51'`, `'2.5'` keep every amount and store the text; back to
    `'2'` restores `'0.5'`.
  - `editRow` sets the text or unit and `edited: true`; `toggleRow` flips
    `ticked` only.
  - `addToListBody`:
    - `{ ok: true, count: 2, body: { items: [{ clientId: 'c1', kindId: 'k1', quantity: 1, unit: 'KG' }, { clientId: 'c3', kindId: 'k3' }] } }`
      from three rows with the middle one unticked and the third without an
      amount (no `quantity`/`unit` keys); the body passes
      `addRecipeToListValidator.parse`.
    - reads `'0,5'` as `0.5`.
    - `'Check the amount of Rice'` for `'0'`, `'1.2345'`, `'abc'` and
      for a scaled `'150000'` (over `MAX_QUANTITY`) on a ticked row; an
      unticked row's bad amount is ignored.
    - nothing ticked → `'Tick at least one item'`.
    - the same `clientId`s on a second call.
  - `addedMessage(3, 'Chicken curry')` → `'Added 3 items from Chicken curry'`;
    `1` → `'Added 1 item from Chicken curry'`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/add-to-list-form.test.ts` → FAIL.
- [ ] **Step 3: Implement.** Scaled text is `String(scaleQuantity(…))`
      (no trailing zeros). Servings counts only as a whole number 1–50.
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add the add-to-list rules`.

### Task 4: Request, Undo and hook

**Files:**

- Modify: `src/lib/recipes/client.ts`
- Modify: `src/hooks/useRecipes.ts`
- Test: `src/tests/lib/recipes/client.test.ts` (fetch stubbed as it is now)

**Interfaces:**

- Consumes: Task 1 `AddRecipeToListBody`; `ensureOk`, `json`,
  `deleteListItem`, `ShoppingRequestError`, `shoppingKeys`
  (`src/lib/shopping/client.ts`); `ShoppingListItemJson`.
- Produces:

  ```ts
  export async function addRecipeToListRequest(
    recipeId: string,
    body: AddRecipeToListBody
  ): Promise<ShoppingListItemJson[]>;
  export interface UndoResult {
    removed: number;
    kept: { name: string; reason: string }[];
  }
  export async function undoRecipeAdd(
    items: Pick<ShoppingListItemJson, 'id' | 'kind'>[]
  ): Promise<UndoResult>;
  export function undoMessage(result: UndoResult): string;
  // useRecipes.ts
  export function useAddRecipeToList(recipeId: string); // mutation: body → ShoppingListItemJson[]; on success invalidates shoppingKeys.list()
  ```

- [ ] **Step 1: Write the failing tests:**
  - `addRecipeToListRequest` posts JSON to
    `/api/recipes/<encoded id>/add-to-list`, no `signal`, resolves
    `body.items` on 201 and on 200; a 404 `{ error: 'Recipe not found' }`
    rejects with `ShoppingRequestError` of that message.
  - `undoRecipeAdd` sends one `DELETE /api/shopping/items/<id>` per item;
    204 and 404 count as removed; a 409 `{ error: 'Ticked by your partner' }`
    keeps `{ name: 'Onions', reason: 'Ticked by your partner' }`; one
    failure does not stop the others (`Promise.allSettled`).
  - `undoMessage`: `{ removed: 3, kept: [] }` → `'Removed 3 items'`;
    `{ removed: 2, kept: [Onions] }` →
    `'Removed 2 items. Onions stays: Ticked by your partner'`;
    `{ removed: 1, kept: [] }` → `'Removed 1 item'`; two kept are joined
    with `'; '`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/client.test.ts` → FAIL.
- [ ] **Step 3: Implement** the three functions and the hook (no test:
      hooks need React).
- [ ] **Step 4: Run** the test → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add the add-to-list request and undo`.

### Task 5: The screen

**Files:**

- Create: `src/app/shopping/recipes/[id]/add/page.tsx` (server)
- Create: `src/components/recipes/add-to-list-client.tsx`
- Modify: `src/app/shopping/recipes/[id]/page.tsx` (an "Add to list"
  button first in the action row)

**Interfaces:**

- Consumes: `getRecipe`; Tasks 3 and 4; `UNIT_OPTIONS`.
- Produces: `<AddToListClient recipe={RecipeJson} />`.

- [ ] **Step 1: Page**: session check → `redirect('/auth/signin')`;
      `getRecipe` or `notFound()`; back link "← <recipe name>" to the
      recipe; heading `Add “<name>” to the list`.
- [ ] **Step 2: Client**: state from `addToListDraft(recipe, () => crypto.randomUUID())`,
      made once (`useState` initialiser). A servings input
      (`inputMode="numeric"`, label "Servings", "recipe: N" beside it).
      One row per ingredient: a native checkbox in a 44px label with the
      kind name, then quantity (`inputMode="decimal"`, `aria-label="Amount of <kind>"`,
      `aria-invalid` when `parseQuantityInput` gives NaN) and the unit
      select; an unticked row is greyed. The button reads "Add N items"
      ("Add 1 item"), disabled at 0 or while pending. On tap:
      `addToListBody`; `ok: false` → `toast.error(error)`; else
      `useAddRecipeToList`. On success: `toast.success(addedMessage(…),
{ duration: 10_000, action: { label: 'Undo', onClick: … } })`, where
      Undo runs `undoRecipeAdd(items)`, then `toast(undoMessage(result))`,
      and finally invalidates `shoppingKeys.list()`; then
      `router.push('/shopping')`. On error: `toast.error(error.message)`,
      the screen as it was.
- [ ] **Step 3: View page**: an "Add to list" `Link` styled as the
      primary 44px button (`ShoppingCart` icon) to
      `/shopping/recipes/<id>/add`, before Edit.
- [ ] **Step 4: Run** `yarn type-check` → exit 0.
- [ ] **Step 5: Commit** `feat(recipes): add a dish to the list`.

### Task 6: The seed's guard

**Files:**

- Create: `src/lib/seed/guard.ts`
- Test: `src/tests/lib/seed/guard.test.ts`

**Interfaces:**

- Produces:

  ```ts
  /** sha256 hex prefixes of known nonprod strings (memory local-env: CachyOS 2026-11-14, phone 2026-12-02). */
  export const NONPROD_FINGERPRINTS: readonly string[]; // ['e29cb7b0d413', '9f9904a0f009']
  export function fingerprint(url: string): string; // first 12 hex chars of sha256(url)
  export function readEnvValue(
    envText: string,
    name: string
  ): string | undefined;
  export function nonprodUrl(args: {
    envText: string | undefined; // .env's contents; undefined when missing
    env: Record<string, string | undefined>; // process.env
    fingerprints?: readonly string[];
  }): string; // .env's DATABASE_URL with connect_timeout=30&pool_timeout=60 appended
  ```

  Why fingerprints: both databases report the same host, so nothing in
  the string's visible parts tells them apart; a 12-character hash prefix
  leaks nothing of the key and fails closed when a string is rotated.

- [ ] **Step 1: Write the failing tests** (each refusal throws an
      `Error` with exactly this message):
  - `readEnvValue` reads `DATABASE_URL=x`, `export DATABASE_URL="x"`,
    `DATABASE_URL='x'` with a trailing CR; a commented line and a missing name →
    `undefined` (the same reading as `env_value` in
    `scripts/migrate-prod.sh`).
  - `fingerprint('abc')` → `'ba7816bf8f01'`.
  - no `.env` → `'No .env here: the seed runs only against the database in .env'`.
  - `VERCEL` set, or `NODE_ENV` `'production'` →
    `'Refusing to seed from a production environment'`.
  - no `DATABASE_URL` in `.env` → `'.env has no DATABASE_URL'`.
  - `.env`'s `DIRECT_URL` differs from its `DATABASE_URL` →
    `'.env holds two different database strings; the seed expects one'`.
  - `env.DATABASE_URL` or `env.DIRECT_URL` set to anything but `.env`'s →
    `'DATABASE_URL is set in the environment to another database; unset it'`
    (with `DIRECT_URL` in the message for that one).
  - an unlisted fingerprint →
    `".env's database (fingerprint <fp>) is not a known nonprod string. If it is a new nonprod string, add <fp> to NONPROD_FINGERPRINTS in src/lib/seed/guard.ts"`.
  - a listed one → the URL with `?connect_timeout=30&pool_timeout=60`
    appended, or `&…` when it already has a query.
- [ ] **Step 2: Run** `yarn test src/tests/lib/seed/guard.test.ts` → FAIL.
- [ ] **Step 3: Implement** with `node:crypto` `createHash`. Checks in
      the order above.
- [ ] **Step 4: Run** the test → PASS. Then check the method against the
      memory's fingerprint: `node -e` printing `fingerprint` of the local
      `.env`'s `DATABASE_URL` must equal a listed one (`9f9904a0f009` on
      the phone, checked by shell while planning: `printf %s "$v" | sha256sum`).
      Print only the 12 characters, never the value.
- [ ] **Step 5: Commit** `feat(seed): guard the seed to nonprod`.

### Task 7: The seed

**Files:**

- Create: `src/lib/seed/seed-data.ts` (the rows, as constants)
- Create: `src/lib/seed/nonprod-seed.ts`
- Create: `scripts/seed-nonprod.cjs` (the runner)
- Modify: `package.json` (`"seed:nonprod": "node scripts/seed-nonprod.cjs"`;
  `jiti` `2.4.2` as a devDependency, the version already installed, so
  the runner does not lean on a transitive package)
- Test: `src/tests/lib/seed/nonprod-seed.test.ts`

**Interfaces:**

- Consumes: Task 6 `nonprodUrl`; `findOrCreateKind`
  (`src/lib/shopping/kinds.ts`), `createRecipe`, `replaceRecipe`
  (`src/lib/recipes/recipes.ts`), `recomputeAccountBalance`
  (`src/lib/transactions/balance.ts`), `escapeLikePattern`.
- Produces:

  ```ts
  export interface SeedReport {
    householdId: string;
    partner: boolean; // a second user exists
    accounts: number;
    transactions: number;
    kinds: number;
    listItems: { created: number; reset: number };
    recipes: { created: number; replaced: number };
  }
  export async function seedNonprod(
    client: PrismaClient,
    today: Date
  ): Promise<SeedReport>;
  ```

  The runner: `createJiti(__filename, { alias: { '@': <repo>/src } })`,
  reads `.env` with `fs` (`undefined` when missing), `nonprodUrl`, then
  `new PrismaClient({ datasourceUrl })` from `src/generated/prisma`,
  `seedNonprod(client, new Date())`, prints the report, disconnects; exit 1
  with the guard's message on a refusal. Nothing in the seed imports
  `@/lib/db`, directly or through a helper (`grep` the import graph of the
  four helpers before running it).

**The data** (`seed-data.ts`; the "(seed)" names keep seed rows apart
from anything typed on `nonprod` by hand):

- Accounts, fixed ids: `seed-account-cash` "Cash (seed)" EUR `CASH`
  opening 150; `seed-account-bank` "Bank (seed)" EUR `BANK_ACCOUNT`
  opening 2400; `seed-account-pln` "Savings (seed)" PLN `BANK_ACCOUNT`
  opening 5000.
- 12 transactions, ids `seed-tx-01`…`seed-tx-12`, dated by days before
  `today` at 12:00 UTC (0, 1, 3, 6, 10, 15, 21, 28, 35, 42, 49, 56), so
  this month and the last both have rows: both types, categories from
  `DEFAULT_CATEGORIES` (a salary into the bank, `Food & Groceries` from
  cash and bank, one PLN income and one PLN expense), descriptions ending
  " (seed)"; three of them by the partner when there is one.
- Kinds by name, with categories by the migration's names: Chicken wings
  (Meat & fish), Coconut milk, Rice, Pasta, Oil (Pantry), Onions, Garlic,
  Tomatoes, Apples (Fruit & veg), Milk, Parmesan (Dairy & eggs), Bread
  (Bakery).
- List items, `clientId` `seed:<key>`: Milk 2 L; Bread 1 pcs; Apples 1 KG;
  Garlic (no amount); Tomatoes 0.5 KG ticked by the author; Onions 1 KG
  ticked by the partner (skipped without one). No `recipeId`.
- Recipes: "Chicken curry (seed)", serves 2: Chicken wings 0.5 KG,
  Coconut milk 1 PCS, Onions 1 PCS (note "finely chopped"), Oil (note
  "for frying"), Rice 0.25 KG; method two lines. "Tomato pasta (seed)",
  serves 4: Pasta 0.5 KG, Tomatoes 0.8 KG, Garlic 2 PCS, Parmesan 100 G,
  Oil; no method.

**Re-run rules** (`nonprod-seed.ts`): the household is the only one
(`household.findMany({ take: 2 })`: none or two → `'Expected exactly one household'`);
the author is its first user by `createdAt`, the partner the second
(none → `'No user in the household yet: sign in once first'`). Accounts
and transactions are upserted by id (dates move with `today`), then each
seed account's balance is recomputed inside `client.$transaction`. Kinds
go through `findOrCreateKind(client, …)` (a category only matters when it
creates). A list item whose `clientId` is on the list (`tripId` null) is
reset to its seeded amount and tick; one a trip took gets `clientId: null`
and a fresh row is created; a missing one is created. A recipe found by
name (`mode: 'insensitive'`, `escapeLikePattern`) is replaced with
`replaceRecipe`, else created with `createRecipe`. Nothing else is
deleted or changed.

- [ ] **Step 1: Write the failing tests** (fake client; `findOrCreateKind`,
      `createRecipe`, `replaceRecipe`, `recomputeAccountBalance` mocked
      as `recipes.test.ts` mocks kinds):
  - refuses with no household, with two, and with no user (messages above);
    nothing written.
  - upserts the three accounts and twelve transactions by id with
    `householdId` and the right authors; dates are `today` minus the days
    at 12:00 UTC (`today` fixed in the test).
  - recomputes each seed account's balance in a `$transaction`.
  - without a partner, no row is ticked by anyone but the author and the
    Onions row is skipped; `partner: false`.
  - list items: a stored unbought row is reset with `update` (no create);
    a stored bought row gets `clientId: null` and a new row; a missing one
    is created; the report counts each.
  - recipes: an existing name → `replaceRecipe` with the seeded input;
    none → `createRecipe`; the ingredient inputs name kinds by id.
- [ ] **Step 2: Run** `yarn test src/tests/lib/seed/nonprod-seed.test.ts` → FAIL.
- [ ] **Step 3: Implement** the data, the seed and the runner; add the
      script and `yarn add -D jiti@2.4.2`.
- [ ] **Step 4: Run** the test → PASS; `yarn type-check` → exit 0.
- [ ] **Step 5: Run it on `nonprod`** (announce first): `yarn seed:nonprod`
      on the phone, from a bash script that only runs it (the runner adds
      the timeouts itself; no URL on any command line). Expected: a report
      with `created` counts. Run it a second time: `listItems.created` and
      `recipes.created` 0, the rest reset or replaced. Then with
      `DATABASE_URL=x yarn seed:nonprod`: exit 1 with the environment
      refusal and nothing written.
- [ ] **Step 6: Commit** `feat(seed): seed nonprod for checks`.

### Task 8: Verify, smoke, docs, reviews

- [ ] **Step 1: Checks**, in parallel: `yarn lint`, `yarn format:check`,
      `yarn test`; then `yarn type-check` and `yarn build` one after the
      other. Each exits 0; report the counts from each run.
- [ ] **Step 2: API smoke on `yarn dev`** against `nonprod` with a
      minted cookie: `POST /api/recipes/<Chicken curry (seed) id>/add-to-list`
      with two rows → 201; the same body again → 200 with the same ids;
      `GET /api/shopping/items` holds each once; a foreign kind id → 404;
      no cookie → 401; `/shopping/recipes/<id>/add` → 200, an unknown id → 404. Delete the two rows through `DELETE /api/shopping/items/<id>`.
- [ ] **Step 3: Headless run** (Playwright MCP, `{ exact: true }`
      selectors): on the seed curry's add screen, servings 2 → 4 shows
      Chicken wings 1 kg; edit Rice to 0.4, servings back to 2 keeps 0.4;
      untick Onions; "Add 4 items"; the toast names the dish; Undo removes
      them (list back as before). Delete `.playwright-mcp/`. If the
      partner-ticked Onions row exists, add the curry again with Onions
      ticked, tick nothing, and Undo: every row goes (the partner's tick is
      on the seed row, not these), which is right; the 409 path is covered
      by Task 4's tests and owed on a real phone.
- [ ] **Step 4: Docs.**
  - `CLAUDE.md` **Recipes**: the add screen, the route and its replay,
    `add-to-list-form.ts`, Undo through the list's delete. Under "Two
    databases": the seed (`yarn seed:nonprod`, what it holds, the
    fingerprint guard and how to list a new string, safe to re-run; it
    tops up and resets its own rows only). Under **Data**'s smoke-test
    notes: smoke runs use the seed's rows instead of making their own.
  - Spec status line: "slice 3 built on `feat/recipes-add-to-list`".
  - `docs/browser-checks.md`: "Add to list (PR for recipes slice 3)", the
    phone layout of the screen and Undo after a partner's tick on a real
    second account.
  - Commit `docs(recipes): map add to list and the seed`.
- [ ] **Step 5: Reviews.** `security-reviewer` on the range (the new
      route, the seed's guard), and the whole-branch `task-reviewer-capable`
      review against this plan and the spec; fix what they find, re-run
      Step 1. Then the PR text for Vlad: milestone Family M2, the recipes
      issue's labels, assigned to Vlad, no `Closes` (slice 4 follows).
