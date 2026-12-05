# Recipes slice 4: trip merge and the merged line — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finishing a trip makes one receipt line per kind and product, with
every list row linked to its line through `ShoppingListItem.purchaseLineId`;
and the list shows the unticked rows of one kind as one line (total, dishes,
brand, a ▾ breakdown) that ticks and deletes as a whole.

**Architecture:** One pure module, `src/lib/shopping/quantities.ts`, sums
quantities within a dimension (g with kg, ml with L, pcs alone) in integer
thousandths. The server (`finishTrip()`) and the list view both use it, so a
line on the list and the receipt line it becomes show the same total. The
trip writes keep their locks and transactions. Only the row-to-line link turns
around: rows point at their line, and `PurchaseLine.listItemId` is neither
written nor read again (a later PR drops it). On the list, grouping stays a
view over rows (spec approach A): `groupShoppingList()` returns lines; a line
tick or delete sends one existing request per row, and the order and offline
rules for those requests are plain functions so Vitest can test them.

**Tech Stack:** Next.js 15 App Router, Prisma 6.9 on Postgres
(`createManyAndReturn`), React Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-recipes-design.md`: slice 4;
flow 3, "The merged line on the list"; flow 4, "Finishing a trip"; "Data
model", "Rows to receipt line"; "Constraints".

**Where this sits.** Slice 4 of four, split into two PRs because it touches
about 14 source files:

- **PR 4a, "Trip merge"** (Tasks 1–4): branch `feat/recipes-trip-merge`,
  cut from `origin/master` at `4ad0986`. Server only. A trip with two
  "Milk" rows gets one receipt line. The list looks as it does today.
- **PR 4b, "Merged line"** (Tasks 5–9): branch `feat/recipes-merged-line`,
  cut from `origin/master` after PR 4a merges. It closes issue #128.

Neither PR changes the schema: `purchaseLineId` and `recipeId` came with
slice 1, so nothing has to run on `prod`. Each PR gets the whole-branch
`task-reviewer-capable` review and a `security-reviewer` pass. 4a changes
`finishTrip()` locking paths and the receipt API. 4b changes the list API's
answer. Both PRs stop for Vlad's go before they open and before they merge.

## Global Constraints

- **Summing quantities.** Quantities add only within one dimension: G with
  KG, ML with L, PCS alone. A total uses the larger unit when it reaches 1
  of it and stays exact at 3 decimals (1.4 kg, 400 g, 1000.5 g). Rows with
  no quantity add nothing. Mixed dimensions come out as separate sums,
  shown as "1 kg + 2 pcs" (spec, flows 3 and 4).
- **Receipt lines.** A trip gets one receipt line per (kind, product) and
  dimension. Rows without a product count as the kind's "unspecified"
  product. Within that group, rows without a quantity join the group's
  first line; when no row has a quantity, there is one line with no
  quantity (spec, flow 4).
- **Row links.** Every row a trip takes gets `purchaseLineId` of its line.
  `deleteLine()` puts back every row pointing at the line. `undoTrip()`
  puts back every row of the trip. Both clear `purchaseLineId`, as well as
  `tripId`, `checkedAt` and `checkedById`.
- **`PurchaseLine.listItemId`** is no longer written or read anywhere. The
  column stays until a later PR drops it (`CLAUDE.md`, migrations).
- **Locks.** `finishTrip()` keeps its lock order and its single
  `db.$transaction`. `deleteLine()` and `undoTrip()` still take
  `lockTripForWrite()` first. Nothing recovers from P2002 inside a
  transaction.
- **Which rows make one line.** Unticked rows of one kind form one line.
  Ticked rows form one line per kind and ticker, so the partner's basket is
  never merged with new rows (spec, goal 4). Queued offline rows (`local:`
  ids) join their kind's unticked line.
- **What a line shows.**
  - The dishes: one dish gives its name; two whose names joined with `, `
    fit in 32 characters give both; otherwise "N dishes". Hand-added rows
    are not dishes.
  - The brand: when exactly one is named, that brand; with two or more,
    "N brands".
  - A line of one row looks like today's row.
- **Tick and delete.** A line tick sends the existing
  `PATCH /api/shopping/items/[id]` once per row, through the offline queue.
  An untick sends only your own ticks (`canUntick()`).
  - Deleting a line of two or more rows asks once (`AlertDialog`), then
    sends the existing `DELETE` per row, with no Undo.
  - Deleting one row (a one-row line, or an entry in the breakdown) keeps
    today's delete with Undo.
- **Copy:**
  - the breakdown entry: the dish's name, or `Added by <name>`;
  - a queued entry: `Waiting to send`;
  - the line delete's confirm: title `Delete all <n> <kind> entries?`,
    action `Delete <n>`;
  - the toast afterwards: `Removed <kind>`.
- **On phones**, controls are 44px tall (`h-11`, `min-h-11`).
- **Tests and data.** Tests never touch a database, and `.tsx` files have
  no tests. Smoke runs use `nonprod`'s "(seed)" rows and delete what they
  add.

## Review Focus

1. **Two rows, one with a quantity and one without** ("Milk 1 L" by hand,
   and "Milk" from a dish), are ticked and finished: one receipt line,
   1 L, with both rows linked to it. Deleting that line puts both rows back
   (Tasks 2, 3).
2. **One kind in two dimensions** ("Onions 1 kg" and "Onions 3 pcs") on one
   trip: two lines, each row linked to its own. Deleting the pcs line puts
   back only the pcs row (Tasks 2, 3).
3. **A trip made before this PR,** whose rows have the backfilled
   `purchaseLineId`: deleting a line still puts its row back. After a trip
   is undone and finished again, the rows link to the new lines, not the
   deleted ones (Task 3).
4. **A line tick that loses signal halfway:** rows already sent stay
   ticked. The failed row and every row after it wait in the queue, in
   order, so nothing overtakes them. A row the server refuses (404 or 409)
   reverts on its own without stopping the others (Task 7).
5. **Float sums:** 0.1 kg + 0.2 kg shows and stores as 300 g, not
   299.99999 g; 0.5 kg + 0.5 kg is 1 kg (Task 1).

---

## PR 4a: Trip merge

### Task 1: Summing quantities

**Files:**

- Create: `src/lib/shopping/quantities.ts`
- Test: `src/tests/lib/shopping/quantities.test.ts`

**Interfaces:**

- Consumes: `QuantityUnit` (type only, from `@/generated/prisma`), so the module stays client-safe.
- Produces:

  ```ts
  export interface QuantityPart {
    quantity: number | null;
    unit: QuantityUnit | null;
  }
  export interface QuantitySum {
    quantity: number;
    unit: QuantityUnit;
  }
  export type Dimension = 'mass' | 'volume' | 'count';
  export function dimensionOf(unit: QuantityUnit): Dimension;
  /** One sum per dimension present, in the order mass, volume, count. */
  export function sumQuantities(parts: QuantityPart[]): QuantitySum[];
  ```

- [ ] **Step 1: Write the failing tests** (`describe('sumQuantities')`):
  - `[{1,'KG'},{400,'G'}]` → `[{ quantity: 1.4, unit: 'KG' }]`
  - `[{0.5,'KG'},{400,'G'}]` → `[{ quantity: 900, unit: 'G' }]`
  - `[{0.1,'KG'},{0.2,'KG'}]` → `[{ quantity: 300, unit: 'G' }]`
  - `[{0.5,'KG'},{0.5,'KG'}]` → `[{ quantity: 1, unit: 'KG' }]`
  - `[{1000.5,'G'}]` → `[{ quantity: 1000.5, unit: 'G' }]` (kg would need 4 decimals)
  - `[{0.3,'L'},{200,'ML'}]` → `[{ quantity: 500, unit: 'ML' }]`
  - `[{2,'PCS'},{1,'KG'},{0.25,'PCS'}]` → `[{1,'KG'},{2.25,'PCS'}]`
  - `[{null,null}]` and `[]` → `[]`; a part with a quantity but no unit is skipped.
  - `dimensionOf`: KG and G → `'mass'`, L and ML → `'volume'`, PCS → `'count'`.
- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/shopping/quantities.test.ts`. Expected: FAIL, because the module is missing.
- [ ] **Step 3: Implement** `sumQuantities` in `src/lib/shopping/quantities.ts`. Count in integer thousandths of the base unit (g, ml, pcs): `Math.round(q * 1000)`, times 1000 for KG and L. Use the larger unit when the total is ≥ 1,000,000 and divisible by 1000 (whole g or ml); otherwise use the base unit at `total / 1000`.
- [ ] **Step 4: Run** the test again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shopping): sum quantities within a dimension`, staging the two files by name.

### Task 2: `finishTrip()` makes one line per kind and product

**Files:**

- Create: `src/lib/shopping/trip-lines.ts`
- Modify: `src/lib/shopping/trips.ts` (`finishTrip()`, the line-making part after `ensureUnspecifiedProducts()`)
- Test: `src/tests/lib/shopping/trip-lines.test.ts`, `src/tests/lib/shopping/trips.test.ts`

**Interfaces:**

- Consumes: `sumQuantities`, `dimensionOf` (Task 1).
- Produces:

  ```ts
  // trip-lines.ts
  export interface TripRow {
    id: string;
    kindId: string;
    productId: string | null;
    quantity: number | null;
    unit: QuantityUnit | null;
  }
  export interface MergedLine {
    productId: string;
    quantity: number | null;
    unit: QuantityUnit | null;
    itemIds: string[];
  }
  /** Groups in first-row order; `unspecified` maps a kind to its "unspecified" product. */
  export function mergeTripRows(
    rows: TripRow[],
    unspecified: Map<string, string>
  ): MergedLine[];
  /** The key that tells a trip's lines apart: product and unit. */
  export const lineKey = (line: {
    productId: string;
    unit: QuantityUnit | null;
  }) => string;
  ```

- [ ] **Step 1: Write the failing `mergeTripRows` tests.**
  - Two rows of kind `k1` without a product, 1 L and 500 ML, give one line: `{ productId: 'unspec-1', quantity: 1.5, unit: 'L', itemIds: ['a','b'] }`.
  - Rows with products `p1` and `p2` of one kind give two lines.
  - Rows of 1 KG, 3 PCS and one with no quantity, under one product, give `[{1,'KG',['a','c']},{3,'PCS',['b']}]`: the row without a quantity joins the first line.
  - Two rows without a quantity give one line, `quantity: null, unit: null`, with both ids.
  - The lines come out in the order of the first row of each group.
  - `lineKey` differs for `{p1,'KG'}`, `{p1,'PCS'}` and `{p1,null}`.
- [ ] **Step 2: Change `trips.test.ts`.** Replace "moves only the finisher's ticked items and makes one line each" and "links each moved row to its receipt line" with:

  - `'makes one line per kind and product and links every row to it'`.

    - `findMany` returns `item-1` (kind-1, prod-1, 1 KG), `item-3` (kind-1, prod-1, 500 G) and `item-2` (kind-2, no product, no quantity).
    - `tx.purchaseLine.createManyAndReturn` is called with `data`:

      - `{ householdId: 'h', tripId: 'trip-1', productId: 'prod-1', quantity: 1.5, unit: 'KG' }`
      - `{ …, productId: 'unspec-2', quantity: null, unit: null }`

      and `select: { id: true, productId: true, unit: true }`. No `listItemId` key.

    - It resolves `[{ id: 'line-a', productId: 'prod-1', unit: 'KG' }, { id: 'line-b', productId: 'unspec-2', unit: null }]`.
    - `tx.$executeRaw` is called once, after it. The joined strings match `/UPDATE "ShoppingListItem"[\s\S]*SET "purchaseLineId" = v\."lineId"[\s\S]*FROM \(VALUES[\s\S]*\) AS v\("itemId", "lineId"\)[\s\S]*li\."tripId" = /`.
    - The values hold the pairs `item-1→line-a`, `item-3→line-a` and `item-2→line-b`, and `'trip-1'`.

  - `'reads the moved rows oldest first'`: `findMany` gets `orderBy: [{ createdAt: 'asc' }, { id: 'asc' }]`.

  In the `tx` fake, add `createManyAndReturn` and remove `createMany` from `purchaseLine`. Keep every other test in the file passing unchanged.

- [ ] **Step 3: Run** `yarn vitest run src/tests/lib/shopping/trip-lines.test.ts src/tests/lib/shopping/trips.test.ts`. Expected: the new tests FAIL.
- [ ] **Step 4: Implement `mergeTripRows`** and rewire `finishTrip()`.
  1. Read the rows with that `orderBy` and `Decimal` → `toNumber()`.
  2. Make the lines with `mergeTripRows`.
  3. Write them with `tx.purchaseLine.createManyAndReturn`, matching the returned rows to the merged lines by `lineKey`. A line with no match throws: it cannot happen, and a silent miss would leave a row unlinked.
  4. Link the rows with one `tx.$executeRaw`: `UPDATE "ShoppingListItem" AS li SET "purchaseLineId" = v."lineId" FROM (VALUES ${Prisma.join(pairs)}) AS v("itemId", "lineId") WHERE li."id" = v."itemId" AND li."tripId" = ${trip.id}`. Each pair is `Prisma.sql\`(${itemId}, ${lineId})\``.
  5. Delete the old backfill-style `UPDATE … pl."listItemId"` and its comment, and update `finishTrip()`'s doc comment ("one line per kind and product").
- [ ] **Step 5: Run** both test files, then `yarn test`. Expected: PASS, with the counts recorded.
- [ ] **Step 6: Commit** `feat(shopping): merge a trip's rows into one line per product`.

### Task 3: Deleting a line and undoing a trip follow `purchaseLineId`

**Files:**

- Modify: `src/lib/shopping/lines.ts` (`deleteLine()`), `src/lib/shopping/trips.ts` (`undoTrip()`)
- Test: `src/tests/lib/shopping/lines.test.ts`, `src/tests/lib/shopping/trips.test.ts`

**Interfaces:**

- Consumes: `lockTripForWrite`.
- Produces: no signature changes.

- [ ] **Step 1: Write the failing tests.** In `lines.test.ts`, replace `'puts the list item of a deleted line back on the list, unticked'` with `'puts every row of a deleted line back on the list, unticked'`:

  - `purchaseLine.findFirst` gets `select: { tripId: true }`, with no `listItemId`.
  - `tx.shoppingListItem.updateMany` gets `{ where: { purchaseLineId: 'line-1', tripId: 'trip-1', householdId: 'h' }, data: { tripId: null, checkedAt: null, checkedById: null, purchaseLineId: null } }`.
  - That update's `invocationCallOrder` is before `tx.purchaseLine.deleteMany`'s, because the foreign key's `SET NULL` would otherwise erase the link first.
  - In `'answers not found for a line already gone'`, the rejection still comes when `deleteMany` counts 0. The rows' update ran in the same transaction, so the rollback undoes it.

  In `trips.test.ts`, the undo test expects `data: { tripId: null, checkedAt: null, checkedById: null, purchaseLineId: null }`.

- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/shopping/lines.test.ts src/tests/lib/shopping/trips.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** In `deleteLine()`, update the rows first, then delete the line, both under the trip lock. Rewrite its doc comment ("puts back every row that went into it"). In `undoTrip()`, add `purchaseLineId: null`.
- [ ] **Step 4: Run** both files. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shopping): put back every row of a deleted line`.

### Task 4: The receipt stops reading `listItemId`; docs

**Files:**

- Modify: `src/lib/queries/shopping-trips.ts` (drop `listItemId` from `ReceiptLineJson`, `receiptInclude` and the mapping; no component reads it)
- Modify: `src/tests/lib/queries/shopping-trips.test.ts`, `src/tests/lib/shopping/receipt-form.test.ts` (fixtures)
- Modify: `CLAUDE.md`, `docs/browser-checks.md`, `docs/superpowers/specs/2026-12-04-recipes-design.md` (status line)

**Interfaces:**

- Produces: `ReceiptLineJson` without `listItemId`.

- [ ] **Step 1: Remove the field.** Run `rg -n "listItemId" src --glob '!src/generated/**'`. Expected: no hits.
- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/queries/shopping-trips.test.ts src/tests/lib/shopping/receipt-form.test.ts`. Expected: PASS.
- [ ] **Step 3: Update `CLAUDE.md`.**
  - Shopping, "Trips": `finishTrip()` makes one line per kind and product (`mergeTripRows()`, `src/lib/shopping/trip-lines.ts`, over `sumQuantities()`) and links rows through `purchaseLineId`. `deleteLine()` and `undoTrip()` put back every linked row.
  - Recipes: replace the sentence "Until the merged-line slice switches trips and receipts over, …" with: `PurchaseLine.listItemId` is no longer written or read; a later PR drops it.
  - Testing paragraph: correct the claim that the generated client has "no root `.env` path". `src/generated/prisma/index.js` sets `schemaEnvPath: "../../../.env"` (seen 2026-12-05). Tests stay safe because `src/tests/setup.ts` sets both URLs before anything loads.
- [ ] **Step 4: Add the browser checks.** Add a section to `docs/browser-checks.md`, "Trip merge (PR for recipes slice 4a)". On a real phone:
  - tick two rows of one kind and finish: the receipt shows one line with the summed quantity;
  - delete that line: both rows come back unticked.
- [ ] **Step 5: Mark the spec.** Change its status line to "slice 4a built on `feat/recipes-trip-merge`".
- [ ] **Step 6: Commit** `refactor(shopping): stop reading the old line link` and `docs(recipes): map the trip merge`, as two commits.
- [ ] **Step 7: Verify PR 4a.**
  - Run `yarn lint`, `yarn format:check` and `yarn test` in parallel, then `yarn type-check` and `yarn build` one after the other. Record each run's counts and exit code.
  - **API smoke** on `yarn dev` against `nonprod`, from the seed's rows:
    1. add two "Milk" rows (1 L, 500 ml);
    2. tick both and finish with `payment.mode: 'log'` on a seed account;
    3. `GET` the receipt: expect one Milk line, 1.5 L;
    4. delete the line: both rows are back on the list, unticked;
    5. undo the trip;
    6. delete the two rows and the expense, then re-run `yarn seed:nonprod` to reset the balance.
- [ ] **Step 8: Reviews.** Run `task-reviewer-capable` over the whole branch and `security-reviewer`. Record the tamper check (`git status --porcelain`, `HEAD`) before and after each. **Stop for Vlad** with the PR text.

---

## PR 4b: The merged line on the list

### Task 5: List items carry their dish

**Files:**

- Modify: `src/lib/queries/shopping.ts` (`shoppingListItemInclude` gains `recipe: { select: { id: true, name: true } }`, and `ShoppingListItemJson` gains `recipe: { id: string; name: string } | null`)
- Modify: `src/lib/shopping/offline-queue.ts` (the queued add's preview row: `recipe: null`)
- Modify the fixtures in the nine test files that build `ShoppingListItemJson` or `ShoppingListItemRow` (`rg -ln "checkedById" src/tests`): add `recipe: null`.
- Test: `src/tests/lib/queries/shopping.test.ts`

**Interfaces:**

- Produces: `ShoppingListItemJson.recipe`.

- [ ] **Step 1: Write the failing tests.**
  - `toShoppingListItemJson(row({ recipeId: 'r1', recipe: { id: 'r1', name: 'Chicken curry' } }))` has `.recipe` equal to `{ id: 'r1', name: 'Chicken curry' }`.
  - A row without a recipe gives `recipe: null`.
- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/queries/shopping.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, then run `yarn type-check`. Expected: exit 0, which proves every fixture is updated.
- [ ] **Step 4: Run** `yarn test`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shopping): send the dish with each list item`.

### Task 6: `groupShoppingList()` makes lines

**Files:**

- Modify: `src/lib/shopping/list-view.ts`
- Test: `src/tests/lib/shopping/list-view.test.ts`

**Interfaces:**

- Consumes: `sumQuantities` (Task 1), `formatQuantity`.
- Produces:

  ```ts
  export interface ShoppingListLine {
    key: string; // `${kindId}:open` or `${kindId}:${checkedById}`
    kind: ShoppingListItemJson['kind'];
    items: ShoppingListItemJson[]; // in the order the API sends
    checked: boolean;
    checkedById: string | null;
    checkedBy: string | null;
    total: string | null; // "1.4 kg", "1 kg + 2 pcs"
    dishes: string | null; // "Chicken curry", "Curry, Dal", "3 dishes"
    brand: string | null; // "Brand A", "2 brands"
  }
  export interface ShoppingListGroup {
    key: string;
    label: string;
    lines: ShoppingListLine[];
  } // replaces items
  export function groupShoppingList(
    items: ShoppingListItemJson[]
  ): ShoppingListGroup[];
  export function formatTotal(parts: QuantityPart[]): string | null;
  export interface LineEntry {
    id: string;
    source: string;
    amount: string | null;
    product: string | null;
    note: string | null;
  }
  export function lineEntries(line: ShoppingListLine): LineEntry[];
  export function productLabel(
    product: ShoppingListItemJson['product']
  ): string; // moved from shopping-list-row.tsx
  ```

- [ ] **Step 1: Write the failing tests.** Keep the existing section-order tests, reading `g.lines.map(l => l.key)`. Add:
  - **Grouping:**
    - Two unticked rows of kind `onion` (0.5 KG from "Curry", 400 G by hand) make one line: `total: '900 g'`, `dishes: 'Curry'`, `checked: false`.
    - The same kind with one row ticked by `me` and one unticked makes two lines, with keys `k-onion:me` and `k-onion:open`.
    - Rows ticked by `me` and by `partner` make separate lines.
    - A `local:` row joins its kind's open line.
    - Lines are ordered by their first row.
  - **Totals:**
    - `'1 kg + 2 pcs'` for mixed dimensions;
    - `null` when no row has a quantity.
  - **Dishes:**
    - "Curry" and "Dal" give `'Curry, Dal'`;
    - three dishes give `'3 dishes'`;
    - two dishes whose joined names pass 32 characters give `'2 dishes'`;
    - the same dish twice counts once;
    - only hand-added rows give `null`.
  - **Brands:**
    - one product `{ brand: 'Milka', name: null }` gives `'Milka'`;
    - two products give `'2 brands'`;
    - none gives `null`.
  - **`lineEntries`:**
    - a dish row gives `{ source: 'Curry', amount: '0.5 kg' }`;
    - a hand row gives `{ source: 'Added by Vlad' }`;
    - a `local:` row gives `{ source: 'Waiting to send' }`;
    - a product row's `product` is `'Milka'`.
- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/shopping/list-view.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
  - Build sections as now, then lines within each section, keyed as above.
  - `total` is `formatTotal(line.items)`, which joins `sumQuantities` through `formatQuantity` with `' + '`.
  - The dishes rule (32 characters) is in Global Constraints.
- [ ] **Step 4: Run** the test file. Expected: PASS. Then run `yarn type-check`: it fails on `shopping-page-client.tsx` until Task 8 lands, so commit Tasks 6–8 together or run type-check after Task 8.
- [ ] **Step 5: Commit** `feat(shopping): group the list into merged lines`.

### Task 7: Line tick and line delete

**Files:**

- Create: `src/lib/shopping/line-actions.ts`
- Modify: `src/hooks/useShoppingList.ts`: replace `useSetItemChecked` with `useSetLineChecked` and add `useDeleteListLine`
- Test: `src/tests/lib/shopping/line-actions.test.ts`

**Interfaces:**

- Consumes: `setItemChecked`, `deleteListItem` (`src/lib/shopping/client.ts`), `enqueue`, `dropLocalItem`, `localItemId`, `shouldQueue`, `mustQueue`, `restoreItem`, `refreshListAfterChange`, `flushShoppingQueue`.
- Produces:

  ```ts
  // line-actions.ts
  export interface LineActionResult {
    queued: string[];
    refused: { id: string; error: Error }[];
  }
  export async function sendLineTicks(
    ids: string[],
    checked: boolean,
    deps: {
      send(id: string, checked: boolean): Promise<unknown>;
      queue(id: string, checked: boolean): void;
      mustQueue(): boolean;
      shouldQueue(error: unknown): boolean;
      isLocal(id: string): boolean;
    }
  ): Promise<LineActionResult>;
  export async function deleteLineRows(
    items: Pick<ShoppingListItemJson, 'id' | 'clientId'>[],
    deps: {
      remove(id: string): Promise<unknown>;
      dropLocal(clientId: string): void;
      isLocal(item): boolean;
    }
  ): Promise<{ refused: { id: string; error: Error }[] }>;
  /** The ids a tap on the line changes: every row to tick, or only your own ticks to untick. */
  export function lineTickIds(line: ShoppingListLine, userId: string): string[];

  // useShoppingList.ts
  export function useSetLineChecked(userId: string, kindId: string); // mutate({ ids, checked })
  export function useDeleteListLine(userId: string); // mutate(line)
  ```

- [ ] **Step 1: Write the failing tests.**
  - **`sendLineTicks`:**
    - When `mustQueue()` is true, every id is queued in order and nothing is sent.
    - A `local:` id is queued while the others are sent.
    - When the 2nd of 3 sends throws an error that `shouldQueue` accepts, the 2nd and 3rd are queued in order, the 3rd is never sent, and `queued` equals `['b','c']`.
    - A 409 on the 2nd send (`shouldQueue` false) is put in `refused`, and the 3rd is still sent.
  - **`deleteLineRows`:**
    - local rows are dropped and server rows removed;
    - one refusal does not stop the rest.
  - **`lineTickIds`:**
    - an unticked line gives every id;
    - your own ticked line gives every id;
    - the partner's ticked line gives `[]`.
- [ ] **Step 2: Run** `yarn vitest run src/tests/lib/shopping/line-actions.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement `line-actions.ts`, then the hooks.**
  - **`useSetLineChecked`:**
    - `mutationKey: [...shoppingKeys.all, 'tick', kindId]`, `scope: { id: \`shopping-kind-${kindId}\` }`. Every tick of a kind's rows runs in tap order, even when a row moves between lines.
    - `networkMode: 'always'`, `retry: retryShoppingChange`.
    - `onMutate` applies the optimistic tick to every id, as `useSetItemChecked` did for one.
    - `onSuccess` restores each refused row with `restoreItem(…, { reinsert: false })` and toasts the first refusal that is not a 404. When anything was queued while online, it flushes the queue.
  - **`useDeleteListLine`:**
    - optimistic removal of every row;
    - `onSuccess` restores the refused rows (`restoreItem`) and toasts `Removed <kind>` or the first refusal;
    - no Undo.
  - Delete `useSetItemChecked` once Task 8 no longer uses it.
- [ ] **Step 4: Run** the test file. Expected: PASS.
- [ ] **Step 5: Commit** `feat(shopping): tick and delete a merged line`.

### Task 8: The line on screen

**Files:**

- Create: `src/components/shopping/shopping-list-line.tsx`
- Delete: `src/components/shopping/shopping-list-row.tsx`
- Modify: `src/components/shopping/shopping-page-client.tsx`

**Interfaces:**

- Consumes: `ShoppingListLine`, `lineEntries`, `productLabel`, `canUntick` (Task 6), `lineTickIds`, `useSetLineChecked`, `useDeleteListLine` (Task 7), `useDeleteListItem` (existing), the `AlertDialog` parts as `delete-recipe-button.tsx` uses them.
- Produces: `ShoppingListLine` (default export) with props `{ line: ShoppingListLine; userId: string; onDeleteItem(item: ShoppingListItemJson): void }`.

- [ ] **Step 1: Build the component.**
  - **The line:** the tick button (as today's row, `aria-pressed`, with labels naming the kind), then `kind · brand · total`. The dishes go on the second line, before the meta text (ticked by / waiting / added by for a one-row line, `<n> entries` otherwise).
  - **A line of two or more rows:**
    - a ▾ button (`h-11 w-11`, `aria-expanded`, `aria-controls` the breakdown's id, label `Show where <kind> is needed`);
    - the breakdown is a `<ul>` of `lineEntries`, each with a delete button (`Delete <source>'s <kind>`) that calls `onDeleteItem`;
    - the line's own delete opens the confirm.
  - **A one-row line:** delete calls `onDeleteItem` directly, as today. The partner's ticked line disables every control, as today's `locked`.
- [ ] **Step 2: Wire the page.**
  - Render `group.lines`.
  - The header shows `<ticked lines> of <lines> ticked`.
  - "Finish trip (n)" counts your own ticked lines. A ruling: it matches what you see; cheap to change.
- [ ] **Step 3: Run** `yarn type-check`, `yarn lint` on the touched files, and `yarn test`. Expected: exit 0 each, with counts.
- [ ] **Step 4: Commit** `feat(shopping): show merged lines with a breakdown`.

### Task 9: Docs and verify PR 4b

**Files:**

- Modify: `CLAUDE.md` (Shopping: the page now renders `shopping-list-line.tsx`; `groupShoppingList()` makes lines; the line tick and delete live in `line-actions.ts`, run per row through the queue, with the per-kind scope)
- Modify: `docs/browser-checks.md`: a new section, "Merged line (PR for recipes slice 4b)"
- Modify: the spec's status line

- [ ] **Step 1: Write the docs edits** and the browser-check items, to run on a real phone:
  1. add a dish that shares a kind with a hand-added row: one line with the total and the dish name;
  2. open ▾ and delete one entry: Undo restores it;
  3. tick the line on one phone: the partner sees it ticked by you, and a dish added afterwards appears as a new unticked line;
  4. delete a multi-row line: the confirm appears, then the line is gone;
  5. tick the line in airplane mode, then reconnect: every row arrives.
- [ ] **Step 2: Commit** `docs(recipes): map the merged line`.
- [ ] **Step 3: Verify.**

  - Run `yarn lint`, `yarn format:check` and `yarn test` in parallel, then `yarn type-check` and `yarn build` one after the other, with counts.
  - Headless Chromium run (Playwright MCP, `{ exact: true }` selectors) on `yarn dev` with a minted cookie:

    1. add the seed curry for 2;
    2. check that a hand-added "Onions (seed)" row and the curry's onions show as one line;
    3. open ▾ and check its entries;
    4. tick the line, then untick it;
    5. delete the curry's rows through the breakdown.

    Delete `.playwright-mcp/` afterwards.

- [ ] **Step 4: Reviews.** Run `task-reviewer-capable` over the whole branch and `security-reviewer`, with tamper checks. **Stop for Vlad** with the PR text (`Closes #128`).
