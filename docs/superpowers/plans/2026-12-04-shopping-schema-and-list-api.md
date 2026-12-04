# Shopping list: schema and list API — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add every table of the shopping spec in one additive migration, and
the household-scoped API for the shopping list itself (categories, kind
suggestions, list items: add, tick, untick, delete).

**Architecture:** Prisma models in `prisma/schema.prisma` plus a hand-finished
migration (case-insensitive unique indexes and seeded categories need raw
SQL). Name rules and kind lookup live in `src/lib/shopping/`, input schemas in
`src/lib/validators/shopping.validator.ts`, the list read in
`src/lib/queries/shopping.ts`, routes under `src/app/api/shopping/`. Every
route follows `src/app/api/accounts/route.ts`: `getAuthSession()`, 401, Zod,
household filter, `toJsonMoney()`.

**Tech Stack:** Next.js 15 App Router route handlers, Prisma 6 on Postgres,
Zod 4, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`

**Where this sits.** Slice 1 of the spec ships to the family as one piece but
lands as these PRs, each with its own plan written after the previous one
merges, so each plan argues from the code as it then is:

1. **This plan:** schema, migration, list API.
2. The `/shopping` page: list grouped by category, add with kind
   suggestions, tick, 15 s poll, navigation entry.
3. Finish trip (attach or log), undo trip, receipt step API and page.
4. Working without signal (the phone's queue).
5. Purchase-lines CSV export.

## Global Constraints

- Migration is additive only: new tables, enums, indexes; no change to an
  existing column (CLAUDE.md, the migration steps under "Two databases").
- Every new table carries `householdId` (non-null) and every query filters on
  `session.user.householdId`; an id from a request that is not the
  household's answers 404.
- Names (category, kind, shop, brand, product name) are trimmed and runs of
  whitespace collapsed to one space before a write; uniqueness is
  case-insensitive.
- Units: `G`, `KG`, `ML`, `L`, `PCS`. Quantity `DECIMAL(12,3)`, price
  `DECIMAL(14,2)`.
- Seeded categories, in this `sortOrder` (0–8): Fruit & veg, Meat & fish,
  Dairy & eggs, Bakery, Pantry, Frozen, Drinks, Household, Other.
- Ticking an item another user has ticked is a no-op; unticking clears only
  your own tick; an item that has a `tripId` cannot be ticked, unticked or
  deleted (409).
- A create carrying a `clientId` already stored in the household answers
  200 with the stored row instead of creating another.
- Tests never touch a database (`src/tests/setup.ts`); route tests mock
  `@/lib/db` and `@/lib/auth` as `src/tests/api/accounts.route.test.ts`
  does.
- Applying the migration to `nonprod` is announced to Vlad first; `prod`
  only by Vlad, by hand, before the merge (CLAUDE.md steps).
- **No unique-violation recovery inside `db.$transaction`.** After a
  unique violation (Prisma `P2002`) Postgres refuses every later statement
  in the same transaction, and Prisma adds no savepoint; so every
  "create, and on `P2002` re-read" path in this plan runs on `db`, outside
  any interactive transaction. Mocked tests cannot show this; Task 1 Step 6
  checks it against `nonprod`.
- `clientId` is unique per household: `@@unique([householdId, clientId])`
  (a refinement of the spec's `clientId String? @unique`, so another
  household's id can never collide).

## Review Focus

1. **A quantity like 0.125 kg sent through `toJsonMoney()`** comes back as
   0.13 (it rounds every Decimal to cents). Quantities must leave the server
   with 3 decimals → Task 4 test `keeps three decimals of a quantity`.
2. **"chicken wings" typed while "Chicken wings" exists** must reuse the
   kind, not fail or duplicate → Task 3 test `reuses a kind regardless of
case and spaces`.
3. **Two phones creating the same new kind at once** must both end with one
   kind (unique violation re-read) → Task 3 test `re-reads the kind after a
unique violation`.
4. **A resent offline add** (same `clientId`) must not create a second item
   → Task 5 test `answers 200 with the stored item for a known clientId`.
5. **Ticking an item from another household by id** must answer 404 and
   write nothing → Task 6 test `answers 404 for another household's item`.

---

### Task 1: Schema and migration

**Files:**

- Modify: `prisma/schema.prisma`
- Create: `prisma/migrations/20261204120000_shopping_list/migration.sql`
- Test: `src/tests/lib/shopping/migration.test.ts`

**Interfaces:**

- Produces: Prisma models `ProductCategory`, `ProductKind`, `Product`,
  `Shop`, `ShoppingListItem`, `ShoppingTrip`, `PurchaseLine`, enum
  `QuantityUnit`, with the fields of the spec's "Data model" (including
  `checkedById`, `PurchaseLine.householdId` and both `clientId` columns).
  Relation fields, by these exact names (Task 4 includes them):

  - `ShoppingListItem`: `household`, `kind`, `product`,
    `addedBy User @relation("ListItemAddedBy", …)`,
    `checkedBy User? @relation("ListItemCheckedBy", …)`, `trip`,
    `purchaseLine PurchaseLine?` (one-to-one through `listItemId @unique`).
  - `ShoppingTrip`: `household`, `shop`, `transaction`,
    `createdBy User @relation("TripCreatedBy", …)`, `items`, `lines`.
  - `PurchaseLine`: `household`, `trip`, `product`, `listItem`.
  - `ProductCategory.kinds`, `ProductKind.category`/`products`/`listItems`,
    `Product.kind`/`listItems`/`lines`, `Shop.trips`.
  - Back-relation lists on `Household` (one per new table), on `User`
    (`listItemsAdded`, `listItemsChecked`, `tripsCreated`) and
    `Transaction.shoppingTrip ShoppingTrip?`. Run `yarn prisma format`
    after editing; it must exit 0.

- [ ] **Step 1: Write the failing test.** It reads the migration file as text
      and pins the parts Prisma cannot express:

```ts
// src/tests/lib/shopping/migration.test.ts
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const sql = readFileSync(
  'prisma/migrations/20261204120000_shopping_list/migration.sql',
  'utf8'
);
it('makes names unique case-insensitively', () => {
  expect(sql).toMatch(
    /UNIQUE INDEX "ProductCategory_householdId_name_ci_key" ON "ProductCategory"\s*\("householdId", lower\("name"\)\)/
  );
  expect(sql).toMatch(/UNIQUE INDEX "ProductKind_householdId_name_ci_key"/);
  expect(sql).toMatch(/UNIQUE INDEX "Shop_householdId_name_ci_key"/);
  expect(sql).toMatch(
    /UNIQUE INDEX "Product_kind_brand_name_ci_key" ON "Product"\s*\("kindId", lower\(coalesce\("brand", ''\)\), lower\(coalesce\("name", ''\)\)\)/
  );
});
it('seeds the nine categories for every household', () => {
  for (const name of [
    'Fruit & veg',
    'Meat & fish',
    'Dairy & eggs',
    'Bakery',
    'Pantry',
    'Frozen',
    'Drinks',
    'Household',
    'Other',
  ])
    expect(sql).toContain(`'${name}'`);
  expect(sql).toMatch(/INSERT INTO "ProductCategory"[\s\S]*FROM "Household"/);
});
it('only adds', () => {
  expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i);
});
it('holds only SQL', () => {
  expect(sql.trimStart()).toMatch(/^(--|CREATE)/);
  expect(sql).not.toMatch(/yarn run|Environment variables loaded/);
});
```

- [ ] **Step 2: Run it:** `yarn test src/tests/lib/shopping/migration.test.ts`
      → FAIL (ENOENT: the migration file does not exist yet).
- [ ] **Step 3: Edit the schema.** Models as in the spec. Do **not** add
      Prisma `@@unique` on names (the indexes are expression indexes in SQL);
      add `@@index([householdId])` on each household table,
      `@@index([householdId, tripId])` on `ShoppingListItem`,
      `@@index([productId])` on `PurchaseLine`,
      `@@unique([householdId, clientId])` on `ShoppingListItem` and
      `ShoppingTrip`. Above each model with a SQL-only name index, a comment
      naming the index and saying it lives only in the migration's SQL.
      `onDelete`: trip →
      transaction `SetNull`; list item → trip `SetNull`; line → trip
      `Cascade`; line → list item `SetNull`; everything else default
      (`Restrict`), so deleting an in-use kind, product, shop or category fails.
- [ ] **Step 4: Generate the SQL without a database:**
      `git show origin/master:prisma/schema.prisma > <session scratchpad>/schema-before.prisma`, then
      `yarn prisma migrate diff --from-schema-datamodel <that file> --to-schema-datamodel prisma/schema.prisma --script -o prisma/migrations/20261204120000_shopping_list/migration.sql`
      (Prisma's own `-o`: redirecting stdout would write yarn's banner into
      the SQL). Append by hand, with a header comment naming the
      spec: the four case-insensitive unique indexes of Step 1, and

```sql
INSERT INTO "ProductCategory" ("id", "householdId", "name", "sortOrder")
SELECT gen_random_uuid()::text, h."id", c.name, c.ord
FROM "Household" h
CROSS JOIN (VALUES ('Fruit & veg',0),('Meat & fish',1),('Dairy & eggs',2),('Bakery',3),
  ('Pantry',4),('Frozen',5),('Drinks',6),('Household',7),('Other',8)) AS c(name, ord);
```

- [ ] **Step 5: Run** `yarn prisma generate`, the test (PASS), and
      `yarn type-check` (exit 0).
- [ ] **Step 6: Ask Vlad before applying to `nonprod`**, then
      `yarn prisma migrate deploy`; `yarn prisma migrate status` → "Database
      schema is up to date". Check: 9 rows in `ProductCategory` per household
      (a `node --env-file=.env` count script in the scratchpad, not committed).
      The same script checks the race path: `db.productKind.create` of
      `'CHICKEN WINGS'` where `'Chicken wings'` exists must reject with
      `P2002` (the expression index reported as Prisma's unique error), and
      the row it made, if any, is deleted. If it is not `P2002`, stop and
      tell Vlad: Tasks 3 and 5 rely on it.
- [ ] **Step 7: Commit** schema, migration, test:
      `feat(shopping): add shopping list and price tables`.

### Task 2: Name rules and validators

**Files:**

- Create: `src/lib/shopping/names.ts`, `src/lib/validators/shopping.validator.ts`
- Test: `src/tests/lib/shopping/names.test.ts`, `src/tests/lib/validators/shopping.validator.test.ts`

**Interfaces:**

- Produces: `normalizeName(value: string): string`;
  `createListItemValidator` (Zod) →
  `CreateListItemData = { clientId?: string; kindId?: string; kindName?: string; categoryId?: string; productId?: string; quantity?: number; unit?: QuantityUnit; note?: string }`;
  `tickListItemValidator` → `{ checked: boolean }`;
  `kindSearchValidator` → `{ q: string }`.

- [ ] **Step 1: Failing tests:**
  - `normalizeName('  Chicken   wings ')` → `'Chicken wings'`; tabs and
    newlines collapse too; case is kept.
  - validator: exactly one of `kindId` / `kindName` (both or neither → issue
    `'Give a kind id or a kind name'`); `kindName` normalised, 1–60 chars
    after normalising; `quantity` positive, max 100000, at most 3 decimals;
    `unit` required when `quantity` is given and refused without it
    (`'Quantity and unit go together'`); `note` ≤ 200 chars, `''` → absent;
    `clientId` 1–64 chars (`'Client id must be 1 to 64 characters'`);
    `categoryId` only with `kindName` (`'A category goes with a new kind
name'`); more than 3 decimals → `'At most 3 decimals'`, checked as
    `Math.abs(Math.round(x * 1000) - x * 1000) < 1e-9` (so `1.005` passes
    and `0.0001` fails); `kindName` length → `'Kind name must be 1 to 60
characters'`; `note` length → `'Note must be at most 200 characters'`.
  - `kindSearchValidator`: `q` normalised, 1–60 chars.
- [ ] **Step 2: Run** `yarn test src/tests/lib/shopping src/tests/lib/validators/shopping.validator.test.ts` → FAIL.
- [ ] **Step 3: Implement** both files (`z.enum(QuantityUnit)` from
      `@/generated/prisma`, as `transaction.validator.ts` does for its type).
- [ ] **Step 4: Run** → PASS. **Step 5: Commit**
      `feat(shopping): add name rules and list validators`.

### Task 3: Find or create a kind

**Files:**

- Create: `src/lib/shopping/kinds.ts`
- Test: `src/tests/lib/shopping/kinds.test.ts`

**Interfaces:**

- Consumes: `normalizeName`.
- Produces:
  `findOrCreateKind(client: Pick<PrismaClient, 'productKind' | 'productCategory'>, householdId: string, name: string, categoryId?: string): Promise<ProductKind>`
  — throws `new ShoppingNotFoundError('Category not found')` for a
  `categoryId` outside the household; the category is checked first,
  before the kind lookup, whenever one is given. Called with `db`, never
  with a transaction client (Global Constraints). `ShoppingNotFoundError` (class
  extending `Error`) is exported from `src/lib/shopping/errors.ts`
  (create it here).

- [ ] **Step 1: Failing tests** with a `vi.fn()` client:
  - `reuses a kind regardless of case and spaces`: for input
    `' chicken  WINGS'`, `findFirst` is called with
    `{ where: { householdId, name: { equals: 'chicken WINGS', mode: 'insensitive' } } }`;
    the stored `'Chicken wings'` row it returns is the result; `create` not
    called.
  - creates with the normalised name and `categoryId` when none found.
  - refuses a foreign `categoryId` (`productCategory.findFirst` by
    `{ id, householdId }` → null ⇒ throws `ShoppingNotFoundError`).
  - `re-reads the kind after a unique violation`: `create` rejects with a
    `Prisma.PrismaClientKnownRequestError` code `P2002`; the second
    `findFirst` returns the row; result is that row.
  - any other create error is rethrown unchanged.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shopping): find or create a product kind`.

### Task 4: Read the list

**Files:**

- Create: `src/lib/queries/shopping.ts`
- Test: `src/tests/lib/queries/shopping.test.ts`

**Interfaces:**

- Produces: `shoppingListItemInclude` (the `include` object, `as const`:
  `kind: { include: { category: true } }`, `product: true`,
  `addedBy: authorSelect`, `checkedBy: authorSelect`);
  `ShoppingListItemRow = Prisma.ShoppingListItemGetPayload<{ include: typeof shoppingListItemInclude }>`;
  `getShoppingList(householdId: string): Promise<ShoppingListItemJson[]>`
  (uses `db`); `toShoppingListItemJson(row: ShoppingListItemRow): ShoppingListItemJson`
  (pure); and the type

```ts
export interface ShoppingListItemJson {
  id: string;
  clientId: string | null;
  kind: {
    id: string;
    name: string;
    category: { id: string; name: string; sortOrder: number } | null;
  };
  product: { id: string; brand: string | null; name: string | null } | null;
  quantity: number | null;
  unit: QuantityUnit | null;
  note: string | null;
  addedBy: string | null; // authorName()
  checkedAt: string | null; // ISO
  checkedBy: string | null; // authorName()
  checkedById: string | null;
  createdAt: string;
}
```

- [ ] **Step 1: Failing tests** (`vi.mock('@/lib/db', …)` with
      `shoppingListItem.findMany`):
  - query: `findMany({ where: { householdId, tripId: null }, include: shoppingListItemInclude, orderBy: [{ createdAt: 'asc' }] })`.
  - result sorted by category `sortOrder`, items without a category last,
    then by `createdAt`.
  - `keeps three decimals of a quantity`: a `new Prisma.Decimal('0.125')`
    quantity → `0.125` (not `0.13`); dates → ISO strings; author names via
    `authorName()`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (quantity with
      `.toNumber()`, never `toJsonMoney`). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shopping): read the household list`.

### Task 5: `GET`/`POST /api/shopping/items`

**Files:**

- Create: `src/app/api/shopping/items/route.ts`
- Test: `src/tests/api/shopping.items.route.test.ts`

**Interfaces:**

- Consumes: `getShoppingList`, `toShoppingListItemJson`,
  `shoppingListItemInclude`, `createListItemValidator`, `findOrCreateKind`,
  `ShoppingNotFoundError`.
- No `db.$transaction` in this route: every step runs on `db` (Global
  Constraints). A kind created for an item whose create then fails stays;
  that is harmless.
- Produces: `GET` → `200 ShoppingListItemJson[]`; `POST` body
  `CreateListItemData` → `201 ShoppingListItemJson` (or `200` for a known
  `clientId`).

- [ ] **Step 1: Failing tests:**
  - both methods: 401 without `session.user`.
  - POST 400 `'Invalid JSON in request body'`; 400 `'Invalid data provided'`
    with `z.flattenError` details.
  - POST with `kindName` calls `findOrCreateKind(db, householdId, name,
categoryId)` and then `db.shoppingListItem.create({ data: { householdId,
addedById: session.user.id, kindId, …optional fields, clientId },
include: shoppingListItemInclude })` → 201.
  - POST 404 `'Category not found'` when `findOrCreateKind` throws
    `ShoppingNotFoundError`.
  - POST with `kindId`/`productId` of another household → 404
    `'Kind not found'` / `'Product not found'` (lookups by
    `{ id, householdId }`); a `productId` whose kind differs from the
    item's kind → 400 `'Product is not of this kind'`.
  - `answers 200 with the stored item for a known clientId`:
    `shoppingListItem.findFirst({ where: { householdId, clientId }, include: shoppingListItemInclude })`
    returns a row ⇒ 200 with it, no create.
  - a `P2002` on create (a concurrent resend) ⇒ the same `findFirst` on
    `db` and 200; if that re-read finds nothing, the error is rethrown
    (500).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement**, shaped like
      `src/app/api/accounts/route.ts`. **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shopping): add and list shopping items`.

### Task 6: `PATCH`/`DELETE /api/shopping/items/[id]`

**Files:**

- Create: `src/app/api/shopping/items/[id]/route.ts`
- Test: `src/tests/api/shopping.items.id.route.test.ts`

**Interfaces:**

- Consumes: `tickListItemValidator`, `toShoppingListItemJson`,
  `shoppingListItemInclude` (on the re-read).
- Produces: `PATCH { checked }` → `200 ShoppingListItemJson`;
  `DELETE` → `204`.

- [ ] **Step 1: Failing tests:**
  - PATCH 400 `'Invalid JSON in request body'`; PATCH 400
    `'Invalid data provided'` for `{ checked: 'yes' }`.
  - 401; `answers 404 for another household's item` (`findFirst` by
    `{ id, householdId }` → null), no `updateMany` call.
  - 409 `'Already bought'` for an item with a `tripId` (PATCH and DELETE).
  - tick: `updateMany({ where: { id, householdId, tripId: null, checkedAt: null }, data: { checkedAt: <Date>, checkedById: me } })`,
    then the row is re-read (with `shoppingListItemInclude`) and returned —
    so a tick on an item the other partner ticked returns their tick
    unchanged (200, no error).
  - `answers 409 when a trip took the item meanwhile`: `updateMany` counts
    0 and the re-read row has a `tripId` (or is gone) ⇒ 409
    `'Already bought'`; the same for untick.
  - untick: `updateMany({ where: { id, householdId, tripId: null, checkedById: me }, data: { checkedAt: null, checkedById: null } })`;
    another user's tick stays.
  - DELETE: `deleteMany({ where: { id, householdId, tripId: null } })`;
    count 0 after the item was found ⇒ 409 `'Already bought'`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (params as
      `context: { params: Promise<{ id: string }> }`, as the account route).
      **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shopping): tick, untick and delete items`.

### Task 7: Categories and kind suggestions

**Files:**

- Create: `src/app/api/shopping/categories/route.ts`,
  `src/app/api/shopping/kinds/route.ts`
- Test: `src/tests/api/shopping.lookups.route.test.ts`

**Interfaces:**

- Produces: `GET /api/shopping/categories` →
  `200 { id, name, sortOrder }[]` ordered by `sortOrder`;
  `GET /api/shopping/kinds?q=chi` →
  `200 { id, name, categoryId }[]`, at most 10, names starting with `q`
  case-insensitively (`startsWith`, `mode: 'insensitive'`), ordered by name.

- [ ] **Step 1: Failing tests:** 401 for both; household filter in both
      queries; 400 `'Invalid query params'` with `z.flattenError` details
      for a missing or empty `q` (as `src/app/api/transactions/route.ts`);
      `take: 10`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(shopping): list categories and suggest kinds`.

### Task 8: Verify, docs, PR

- [ ] **Step 1:** in parallel, `yarn lint`, `yarn format:check`,
      `yarn type-check`, `yarn test`; then `yarn build` alone. Report counts
      and exit codes.
- [ ] **Step 2: Real target:** `yarn dev`, signed in on `nonprod`: POST an
      item by kind name, GET the list, tick, untick, delete; clean up the test
      item (kinds created stay; note which in the PR).
- [ ] **Step 3: Docs sweep:** CLAUDE.md code map gains a "Shopping" block
      (tables, `src/lib/shopping/`, routes, the quantity-not-money rule); a
      dated decision record for the schema, its path checked first with
      `node ~/.claude/workflows/workflow/hooks/check-record.mjs --root /home/dev/repos/money-manager docs/decisions/2026-12-04-shopping-schema.md`
      and written only to the path it prints. Conventions to record in the
      code map: the SQL-only name indexes (a schema-to-database diff would
      drop them) and the no-`P2002`-recovery-in-transactions rule.
- [ ] **Step 4:** whole-branch review (`task-reviewer-capable`) with the
      tamper check; draft the PR (`Family M2: trial` milestone, assigned to
      Vlad, no `Closes`) for Vlad's approval; remind Vlad that `prod` needs
      the migration by hand before the merge.
