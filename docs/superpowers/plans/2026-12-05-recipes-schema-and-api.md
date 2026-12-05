# Recipes: schema and recipe API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the recipe tables and the two list-item links in one additive
migration, and the household-scoped API to list, read, create, replace and
delete recipes.

**Architecture:** Prisma models in `prisma/schema.prisma` plus a
hand-finished migration (a case-insensitive name index and a backfill need
raw SQL), as the shopping migration was made. Input schema in
`src/lib/validators/recipe.validator.ts`; writes in `src/lib/recipes/recipes.ts`
(kinds resolved on `db` with `findOrCreateKind()`, then one
`db.$transaction` per write); reads in `src/lib/queries/recipes.ts`; routes
`src/app/api/recipes/route.ts` and `src/app/api/recipes/[id]/route.ts`,
shaped like `src/app/api/shopping/kinds/[id]/route.ts`.

**Tech Stack:** Next.js 15 route handlers, Prisma 6 on Postgres, Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-recipes-design.md` (slice 1).

**Where this sits.** PR 1 of four (spec, "Slices"). The branch is
`feat/recipes-api`, cut from `docs/recipes-spec` so the spec and this plan
ship in the same PR. Each later slice gets its own plan after this one merges.

## Global Constraints

- Migration additive only: new tables, new nullable columns, indexes, one
  backfill `UPDATE`; no `DROP`, `ALTER COLUMN` or `RENAME`
  (`CLAUDE.md`, "Two databases").
- `Recipe` carries `householdId`; every query filters on
  `session.user.householdId`; any id from a request outside the household
  answers 404.
- Recipe names go through `normalizeName()` and are unique per household
  case-insensitively through an expression index in the migration's SQL only
  (`"Recipe_householdId_name_ci_key"` on `("householdId", lower("name"))`);
  no Prisma `@@unique` on the name.
- Recipe name 1–80 characters; servings an integer 1–50, required; method
  optional, at most 5,000 characters, `''` stored as null; ingredient note at
  most 200 characters; 1–100 ingredients; one ingredient per kind.
- Quantities are `DECIMAL(12,3)` with the list's rules (above zero, at most
  100,000, at most 3 decimals) and leave the server as numbers through
  `.toNumber()`, never `toJsonMoney()`. A quantity and its unit come
  together or not at all.
- No unique-violation recovery inside `db.$transaction`; `findOrCreateKind()`
  runs on `db` before the transaction; a `P2002` that ends a transaction
  is mapped to 409 after it.
- Errors through `handleShoppingError()` and the `Shopping*Error` classes;
  401 through `unauthorized()`, bad JSON through `invalidJson()`.
- Tests never touch a database (`src/tests/setup.ts`); route tests mock
  `@/lib/db` and `@/lib/auth` as `src/tests/api/shopping.kinds.id.route.test.ts`
  does.
- Applying the migration to `nonprod` is announced to Vlad first; `prod`
  only by Vlad, by hand, before the merge.

## Review Focus

1. Both partners save a new recipe with the same name at the same moment:
   one gets 201, the other 409, never a 500 (Task 3, P2002 test).
2. "chicken curry" when "Chicken curry" exists: 409 on create, and on a
   rename of another recipe (Task 3).
3. An ingredient naming another household's kind: 404, nothing written (Task 3).
4. The same kind twice in one recipe, once by id and once by name: 400 (Task 3).
5. A PUT to another household's recipe id: 404 and its ingredients untouched
   (Task 3: the ingredients' `deleteMany` is never called).

---

### Task 1: Schema and migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261205120000_recipes/migration.sql`
- Create: `src/tests/lib/recipes/migration.test.ts`

**Interfaces:**

- Produces: Prisma models `Recipe` and `RecipeIngredient` with the spec's
  fields; `ShoppingListItem.recipeId` / `.recipe` and
  `ShoppingListItem.purchaseLineId` / `.purchaseLine`; back-relations
  `Household.recipes`, `User.recipesCreated`, `ProductKind.recipeIngredients`,
  `PurchaseLine.listItems`.

- [ ] **Step 1: Write the failing test** `src/tests/lib/recipes/migration.test.ts`,
      reading the new migration file as `src/tests/lib/shopping/migration.test.ts`
      does:
  - `it('makes recipe names unique case-insensitively')`: matches
    `/UNIQUE INDEX "Recipe_householdId_name_ci_key" ON "Recipe"\s*\("householdId", lower\("name"\)\)/`.
  - `it('keeps one line per kind in a recipe')`: matches
    `/UNIQUE INDEX "RecipeIngredient_recipeId_kindId_key"/`.
  - `it('links list rows to recipes and receipt lines, both SET NULL')`:
    matches `/"ShoppingListItem_recipeId_fkey"[^;]*ON DELETE SET NULL/` and
    `/"ShoppingListItem_purchaseLineId_fkey"[^;]*ON DELETE SET NULL/`, and
    `/"RecipeIngredient_recipeId_fkey"[^;]*ON DELETE CASCADE/`.
  - `it('backfills the receipt link from PurchaseLine.listItemId')`: matches
    `/UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId"[\s\S]*FROM "PurchaseLine"[\s\S]*"listItemId"/`.
  - `it('only adds')`: no `/\bDROP\b|ALTER COLUMN|RENAME/i`.
  - `it('holds only SQL')`: as the shopping test.
- [ ] **Step 2: Run** `yarn test src/tests/lib/recipes/migration.test.ts` → FAIL (ENOENT).
- [ ] **Step 3: Edit the schema** to the spec's "Data model". Two relations
      now join `ShoppingListItem` and `PurchaseLine`, so both get names:
      the existing one `@relation("LineFromListItem")` on
      `PurchaseLine.listItem` and `ShoppingListItem`'s back-relation, the new
      one `@relation("ListItemsInLine")`. Relation names do not reach SQL:
      the diff must not touch `PurchaseLine_listItemId_fkey`. Add
      `@@index([householdId])` on `Recipe`, `@@index([recipeId])` and
      `@@index([purchaseLineId])` on `ShoppingListItem`,
      `@@index([kindId])` on `RecipeIngredient`. Above `Recipe`, a comment
      naming the SQL-only name index.
- [ ] **Step 4: Generate the SQL without a database**, as the shopping plan
      did: `git show origin/master:prisma/schema.prisma > <scratchpad>/schema-before.prisma`,
      then `yarn prisma migrate diff --from-schema-datamodel <that file> --to-schema-datamodel prisma/schema.prisma --script -o prisma/migrations/20261205120000_recipes/migration.sql`.
      Append by hand, under a header comment naming the spec:

```sql
CREATE UNIQUE INDEX "Recipe_householdId_name_ci_key" ON "Recipe" ("householdId", lower("name"));

UPDATE "ShoppingListItem" li
SET "purchaseLineId" = pl."id"
FROM "PurchaseLine" pl
WHERE pl."listItemId" = li."id";
```

- [ ] **Step 5: Run** `yarn prisma generate`, the test (PASS) and
      `yarn type-check` (exit 0).
- [ ] **Step 6: Ask Vlad before applying to `nonprod`**, then
      `yarn prisma migrate deploy` and `yarn prisma migrate status` →
      "Database schema is up to date". With a `node --env-file=.env` script
      in the scratchpad (not committed): every `PurchaseLine` with a
      `listItemId` has its list row pointing back (count of mismatches 0);
      creating `'CHICKEN CURRY'` beside `'Chicken curry'` in one household
      rejects with `P2002`; delete what the script made.
- [ ] **Step 7: Commit** `feat(recipes): add the recipe tables and list links`.

### Task 2: The recipe input schema

**Files:**

- Modify: `src/lib/validators/shopping.validator.ts` (export `kindName` and
  `quantity`, unchanged)
- Create: `src/lib/validators/recipe.validator.ts`
- Test: `src/tests/lib/validators/recipe.validator.test.ts`

**Interfaces:**

- Produces: `recipeValidator` (Zod) and `type RecipeInput = z.output<typeof recipeValidator>`:
  `{ name: string; servings: number; method: string | null; ingredients: RecipeIngredientInput[] }`,
  where `RecipeIngredientInput = { kindId?: string; kindName?: string; categoryId?: string; quantity?: number; unit?: QuantityUnit; note?: string }`.
  Used for both POST and PUT (a PUT replaces the whole recipe).

- [ ] **Step 1: Write the failing tests:**
  - `accepts a recipe and normalises its name`: `'  Chicken   curry '` →
    `'Chicken curry'`; `method: ''` → `null`; method omitted → `null`.
  - `refuses a name outside 1–80 characters`, `servings 0, 51 or 2.5`,
    `no ingredients` and `101 ingredients`.
  - `needs exactly one of kindId and kindName per ingredient`.
  - `takes a quantity and a unit together or neither`: `{quantity: 1}` and
    `{unit: 'KG'}` refused; both accepted; neither accepted.
  - `refuses a quantity of 0, 100001 or 1.2345`.
  - `refuses a note over 200 characters`; `note: ''` → absent.
- [ ] **Step 2: Run** `yarn test src/tests/lib/validators/recipe.validator.test.ts` → FAIL.
- [ ] **Step 3: Implement** `recipeValidator` from the exported `kindName`
      and `quantity` and `z.enum(QuantityUnit)`, with the limits of Global
      Constraints; the pairing rules in `superRefine` with messages
      `'Give a kind id or a kind name'` and `'Give a quantity with its unit'`.
- [ ] **Step 4: Run** the test → PASS; `yarn test src/tests/lib/validators/shopping.validator.test.ts` still PASS.
- [ ] **Step 5: Commit** `feat(recipes): validate recipe input`.

### Task 3: Recipe writes and reads

**Files:**

- Create: `src/lib/recipes/recipes.ts`
- Create: `src/lib/queries/recipes.ts`
- Test: `src/tests/lib/recipes/recipes.test.ts`, `src/tests/lib/queries/recipes.test.ts`

**Interfaces:**

- Consumes: `RecipeInput` (Task 2); `findOrCreateKind(client, householdId, name, categoryId?)`
  (`src/lib/shopping/kinds.ts`); `normalizeName`, `escapeLikePattern`;
  `ShoppingNotFoundError`, `ShoppingConflictError`, `ShoppingInvalidError`, `isUniqueViolation`.
- Produces, in `src/lib/recipes/recipes.ts` (each takes the client as its
  first parameter, typed `RecipeClient = PrismaClient`, so tests pass a fake):
  - `createRecipe(client, householdId: string, userId: string, input: RecipeInput): Promise<string>` (the new id)
  - `replaceRecipe(client, householdId: string, id: string, input: RecipeInput): Promise<void>`
  - `deleteRecipe(client, householdId: string, id: string): Promise<void>`
- Produces, in `src/lib/queries/recipes.ts`:
  - `getRecipes(householdId: string): Promise<RecipeSummaryJson[]>`, `RecipeSummaryJson = { id: string; name: string; servings: number; ingredientCount: number }`, ordered by name
  - `getRecipe(householdId: string, id: string): Promise<RecipeJson | null>`, `RecipeJson = { id; name; servings; method: string | null; createdById: string; ingredients: { id; kindId; kindName: string; categoryId: string | null; quantity: number | null; unit: QuantityUnit | null; note: string | null; position: number }[] }`, ingredients by `position`

Rules the tests pin (write them first, then implement, then run):

- [ ] **Step 1: Failing tests for `createRecipe`** (fake client of `vi.fn()`s,
      `$transaction` calling its callback with the same fake):
  - `resolves kinds by id within the household, 404 for a foreign one`:
    `productKind.findMany` called with `{ where: { id: { in: [...] }, householdId } }`;
    a missing id → `ShoppingNotFoundError('Kind not found')`, and
    `recipe.create` never called.
  - `finds or creates kinds named by name, before the transaction`:
    `findOrCreateKind` (mocked module) called with `(client, 'h', 'Onions', 'c1')`
    and called before `$transaction`.
  - `refuses the same kind twice`: one by id `k1`, one by name resolving to
    `k1` → `ShoppingInvalidError('Each kind can appear once in a recipe')`.
  - `refuses a name the household already has, any case`:
    `recipe.findFirst` with `name: { equals: escapeLikePattern('Chicken curry'), mode: 'insensitive' }`
    returns a row → `ShoppingConflictError('A recipe with this name already exists')`.
  - `answers a race on the name as a conflict`: `$transaction` rejects with a
    `P2002` `PrismaClientKnownRequestError` → the same `ShoppingConflictError`.
  - `writes the recipe and its ingredients in order`: `recipe.create` data
    has `householdId`, `createdById`, `name`, `servings`, `method`;
    `recipeIngredient.createMany` data positions 0..n-1 in input order.
- [ ] **Step 2: Failing tests for `replaceRecipe` and `deleteRecipe`:**
  - `replace: 404 when the recipe is not the household's`: `recipe.updateMany`
    with `{ where: { id, householdId } }` → `{ count: 0 }` →
    `ShoppingNotFoundError('Recipe not found')`, and
    `recipeIngredient.deleteMany` never called.
  - `replace: a rename onto another recipe's name is a conflict`: the name
    check excludes this recipe (`id: { not: id }`).
  - `replace: swaps every ingredient`: `deleteMany({ where: { recipeId: id } })`
    then `createMany`, inside the one transaction.
  - `delete: 404 when nothing matched`: `recipe.deleteMany` with
    `{ where: { id, householdId } }` → `{ count: 0 }` → `ShoppingNotFoundError('Recipe not found')`.
- [ ] **Step 3: Failing tests for the queries** (mock `@/lib/db`):
      `getRecipe` filters `{ id, householdId }` and returns null for none;
      quantities come back as numbers with 3 decimals kept (`new Prisma.Decimal('0.125')` → `0.125`);
      `getRecipes` orders by name and counts ingredients (`_count`).
- [ ] **Step 4: Run** both files → FAIL.
- [ ] **Step 5: Implement.** Kinds first, on `client`, outside any
      transaction; the duplicate-kind check on the resolved ids; the name
      check; then one `client.$transaction` with the writes. Wrap the
      transaction in a `try` that turns `isUniqueViolation` into the
      conflict error.
- [ ] **Step 6: Run** both files → PASS.
- [ ] **Step 7: Commit** `feat(recipes): create, replace, delete and read recipes`.

### Task 4: The routes

**Files:**

- Create: `src/app/api/recipes/route.ts` (GET, POST)
- Create: `src/app/api/recipes/[id]/route.ts` (GET, PUT, DELETE)
- Test: `src/tests/api/recipes.route.test.ts`, `src/tests/api/recipes.id.route.test.ts`

**Interfaces:**

- Consumes: Tasks 2 and 3. Mock `@/lib/recipes/recipes` and
  `@/lib/queries/recipes` in these tests; the helpers are tested in Task 3.
- Produces: `GET /api/recipes` → 200 `RecipeSummaryJson[]`;
  `POST /api/recipes` → 201 `RecipeJson`;
  `GET /api/recipes/[id]` → 200 `RecipeJson` or 404 `{ error: 'Recipe not found' }`;
  `PUT /api/recipes/[id]` → 200 `RecipeJson`;
  `DELETE /api/recipes/[id]` → 204, as `DELETE /api/shopping/items/[id]`.

- [ ] **Step 1: Failing tests**, for each handler: 401 signed out (helpers
      not called); 400 for bad JSON and for a body `recipeValidator` refuses
      (POST, PUT); the helper's `ShoppingNotFoundError` → 404,
      `ShoppingConflictError` → 409, `ShoppingInvalidError` → 400; success
      status and body as above, with `householdId` and `userId` taken from
      the session, never the body.
- [ ] **Step 2: Run** both files → FAIL.
- [ ] **Step 3: Implement** in the shape of `src/app/api/shopping/kinds/[id]/route.ts`;
      POST and PUT answer with `getRecipe()` of the written id; catch with
      `handleShoppingError(error, '<what>')`.
- [ ] **Step 4: Run** both files → PASS.
- [ ] **Step 5: Commit** `feat(recipes): add the recipe API routes`.

### Task 5: Verify, smoke on nonprod, docs

- [ ] **Step 1: Run the checks**, in parallel: `yarn lint`, `yarn format:check`,
      `yarn test`; then `yarn type-check` and `yarn build` one after the
      other (they share `.next/types`). Each exits 0; report the test counts.
- [ ] **Step 2: Smoke through the API on `yarn dev`** (signed in, or a
      cookie minted as `CLAUDE.md` describes): create a recipe with one kind
      by id and one new kind by name; read it; rename it with a PUT; a second
      create with the same name in other case → 409; delete it → 204, then
      GET → 404. Delete any kind the smoke created if nothing else uses it.
- [ ] **Step 3: Docs.** `CLAUDE.md` code map: a **Recipes** entry (tables,
      the SQL-only name index, the reversed receipt link and that
      `PurchaseLine.listItemId` is dropped in a later PR, files and routes).
      Spec status line: "slice 1 built". Commit
      `docs(recipes): map the recipe API`.
- [ ] **Step 4: Whole-branch review** (`task-reviewer-capable`), then the PR
      text for Vlad, with the `prod` migration steps from `CLAUDE.md`.
