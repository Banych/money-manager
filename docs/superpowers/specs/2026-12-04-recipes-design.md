# Recipes and adding a dish to the shopping list — design

Date: 2026-12-04. Status: approved by Vlad on 2026-12-05; slice 1 built on `feat/recipes-api`, slice 2 on `feat/recipes-pages`, slice 3 on `feat/recipes-add-to-list`, slice 4a (trip merge) on `feat/recipes-trip-merge`, slice 4b (merged line) on `feat/recipes-merged-line`. Milestone: Family M2: trial
(job 2 of `docs/family-plan.md`, "Plan purchases and meals"; flow 6 of
`docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`, the
shopping spec below). Every "Vlad:" line is an answer from the brainstorm of
2026-12-04; "_my call_" marks a choice made without asking, open to change.

## Intent

The household keeps its dishes in the app and, having picked one to cook,
puts what it needs onto the shared shopping list in a few taps. The list then
shows, for each thing to buy, how many dishes it is for and which ones, so
whoever shops knows why "1.4 kg onions" is on it. Bought lines trace back to
the dish (line → list item → recipe), which a later slice can turn into
"what this dish cost".

Vlad: they cook **one dish at a time, mostly**; there is no weekly meal plan.

## Goals

1. A recipe is a name, servings, and a list of ingredients, each a product
   **kind** from the shopping list ("Chicken wings") with an optional quantity
   and unit; a method is optional free text. Both partners see and edit every
   recipe of the household.
2. From a recipe, a short screen adds it to the list: every ingredient starts
   ticked, you untick what you already have, a servings field scales every
   amount, and any single amount can be changed by hand (Vlad: "short screen to
   untick what we have and adjust amounts"). Changes there never edit the
   recipe.
3. On the list, everything still to buy of one kind shows as **one line**:
   the total, "for N dishes", the dish names when there is room, and a ▾
   breakdown listing each part (each dish, and amounts added by hand)
   (Vlad: one entry, summed, with a drop-down showing where it is needed).
4. A line the partner already ticked (it is in their basket) is never
   changed: a dish added afterwards starts a **new unticked line** for its
   share until that trip finishes (Vlad).
5. Finishing a trip gives one receipt line per kind and product, not one per
   list row, so a merged line is not split again on the receipt.

## Non-goals

- A weekly meal plan or calendar.
- Cost per dish on screen (the data allows it later; not shown now).
- Recipe import from videos and websites: parked, its own spec
  (`docs/superpowers/specs/2026-11-25-recipe-video-import-design.md`), which
  writes into the model below.
- Photos, tags, search beyond a name filter, sharing outside the household.
- Adding a dish to the list without signal (_my call_: the screen needs the
  recipe and the list; the offline queue keeps covering single adds and
  ticks).
- Locale-aware units (parked).

## Anti-goals

- Typing a recipe takes longer than writing it on paper. The form must stay a
  name and a list of ingredients; the method is optional and can stay empty.
- Adding a dish silently changes something in the partner's basket.
- A recipe ingredient pins a brand. A dish asks for a kind; the shop decides
  the brand (shopping spec, flow 6).

## Approaches considered

Both build the same screens; they differ in how the list stores a merged line.

- **A. Separate rows, merged on screen (chosen, Vlad 2026-12-04).** Each
  dish's share (and each hand-added amount) stays its own
  `ShoppingListItem` row, with a nullable `recipeId`. The list groups
  unticked rows of one kind into one line; ticking the line ticks all its
  rows; ticked rows group separately, which gives goal 4 for free. Ticks, the
  partner rules, trips and the offline queue keep working on rows as built.
  Cost: finishing a trip must merge rows into one receipt line per kind and
  product (goal 5), and ticking a merged line sends one change per row.
- **B. One row per kind with a parts table.** One `ShoppingListItem` per
  kind holding the total, plus a parts table (dish, amount, who). One tick,
  one receipt line, but add, delete, trip undo and the offline queue all move
  from "a row" to "a total of parts", and existing items need a migration.
  Rejected: the shopping list shipped on 2026-12-04 and B reshapes its data
  before any real use, where A changes only the view.

## Data model

Additive only (new tables, one nullable column), so the old code keeps
running against the new schema until the deploy (`CLAUDE.md`, migrations).

```prisma
model Recipe {
  id          String   @id @default(cuid())
  householdId String
  household   Household @relation(fields: [householdId], references: [id])
  name        String               // unique per household, case-insensitive (SQL index, as the shopping tables)
  servings    Int                  // 1..50
  method      String?              // free text, optional
  createdById String
  createdBy   User     @relation(fields: [createdById], references: [id])
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
  ingredients RecipeIngredient[]
  listItems   ShoppingListItem[]
}

model RecipeIngredient {
  id        String        @id @default(cuid())
  recipeId  String
  recipe    Recipe        @relation(fields: [recipeId], references: [id], onDelete: Cascade)
  kindId    String
  kind      ProductKind   @relation(fields: [kindId], references: [id], onDelete: Restrict)
  quantity  Decimal?      @db.Decimal(12, 3)
  unit      QuantityUnit?
  note      String?                // "finely chopped"
  position  Int                    // order on the recipe
  @@unique([recipeId, kindId])     // one line per kind in a recipe (_my call_)
}

// ShoppingListItem gains:
//   recipeId       String?   recipe       Recipe?       @relation(fields: [recipeId], references: [id], onDelete: SetNull)
//   purchaseLineId String?   purchaseLine PurchaseLine? @relation(fields: [purchaseLineId], references: [id], onDelete: SetNull)
//   @@index([purchaseLineId])
```

- Names go through `normalizeName()` and the `lower(name)` expression index,
  as every shopping name does (`CLAUDE.md`, Shopping). The index lives only
  in the migration's SQL.
- **Rows to receipt line (_my call_, from the builder check).** Today
  `PurchaseLine.listItemId` is `@unique`: one row, one line. A merged
  receipt line stands for several rows, so the link turns around:
  `ShoppingListItem.purchaseLineId` (many rows, one line). The slice 1
  migration adds it and backfills it from `PurchaseLine.listItemId`, so every
  existing trip keeps its links; slice 4 switches the code to it; a later PR
  drops `PurchaseLine.listItemId` once production runs the new code (drop in
  a later PR, `CLAUDE.md`). One migration on `prod` for this feature.
- **Kind and servings required (_my call_).** Every ingredient names a kind:
  "salt, to taste" is the kind Salt with the note "to taste" and no quantity,
  which the list already handles. Servings is required (default 2). The
  shopping spec's flow 6 said a nullable `kindId`, and the parked import spec
  expects `servings Int?` and lines that match no kind; when import is built,
  it relaxes these with its own migration (dropping `NOT NULL` is safe for
  running code) or asks for a kind on review. Requiring them now keeps every
  ingredient addable to the list.
- Deleting a recipe keeps its list rows and past purchase lines; their link
  becomes null (_my call_: a deleted dish should not empty the list).
- `householdId` on `Recipe` is the owner filter; ingredients and list rows
  reach it through the recipe or carry their own.
- The recipe-import spec's `RecipeImportJob` and source fields come later
  and only add to `Recipe`.

## Flows

### 1. Keeping recipes

- Where: a "Recipes" link on the shopping page next to "Prices", and
  `/shopping/recipes` (_my call_: the bottom bar already has five sections
  and "+"; a sixth would crowd it). The list is alphabetical with a name
  filter.
- New and edit: one form. Name, servings (default 2, _my call_), ingredient
  rows, method. An ingredient row picks a kind exactly as the list's add form
  does (suggestions, a new kind asks its category), then an optional
  quantity with the same unit select and decimal input
  (`parseQuantityInput()`). Rows can be reordered and removed. Both
  partners edit any recipe; last save wins (_my call_: two people rarely edit
  one recipe at once).
- Delete: asks to confirm; see the data model for what it keeps.

### 2. Adding a dish to the list

From a recipe's page, "Add to list" opens the screen:

```
Add "Chicken curry" to the list           Servings: [ 4 ] (recipe: 2)
 [x] Chicken wings        1.0 kg     ← doubled from 0.5
 [x] Coconut milk         2 pcs
 [ ] Onions               2 pcs      ← unticked: we have them
 [ ] Oil                  —
 [x] Rice                 0.5 kg
                          [ Add 3 items ]
```

- Every ingredient starts ticked. Servings scales every quantity by
  `new / recipe servings`, rounded to 3 decimals; a hand-edited amount stays
  as typed when servings change afterwards (_my call_). An ingredient
  without a quantity stays without one.
- "Add N items" creates one `ShoppingListItem` per ticked ingredient, with
  `recipeId`, the kind, the (scaled) quantity and unit, no product, added by
  the current user, in one request (`POST /api/recipes/[id]/add-to-list`),
  in one database transaction. A repeat of the same request (a double tap, a
  retry) must not add twice: the body carries a `clientId` per row, as the
  list's add does.
- The toast says what was added and offers Undo, which deletes those rows
  unless a partner has ticked one (then 409 for that row, as delete does).
- No check against what is already on the list: merging happens on screen
  (flow 3). _My call_, following Vlad's merged-line answer; the earlier
  "already on the list" prompt is dropped.

### 3. The merged line on the list

Grouping is a view over rows (`groupShoppingList()` in
`src/lib/shopping/list-view.ts` gains it):

- Rows of one **kind** that are all **unticked** form one line. Ticked rows
  form lines by who ticked them, so a partner's ticked "Onions 1 kg" stays its
  own line, and a dish added later shows as a new unticked line beside it
  (goal 4).
- The line shows the kind, the total, and "· N dishes" (dish names instead
  when they fit; one dish shows its name). Hand-added rows count as "Added by
  &lt;name&gt;" in the breakdown, not as a dish.
- Totals add within one dimension: G with KG, ML with L, PCS alone. The total
  shows in the larger unit when it reaches 1 of it (1.4 kg, 400 g). Rows with
  no quantity add nothing; mixed dimensions show as "1 kg + 2 pcs".
- A row naming a product (a brand) joins its kind's line; the line shows the
  brand when exactly one is named, else "2 brands" with the brands in the
  breakdown (_my call_).
- ▾ opens the breakdown: one entry per row with its source and amount, and a
  delete for each (the existing delete, its rules unchanged). Deleting the
  merged line deletes every row in it after one confirm.
- Ticking a merged line ticks each of its rows (one change per row through
  the existing tick and offline queue); unticking reverses only your own
  ticks, as now (`canUntick()`).

### 4. Finishing a trip

`finishTrip()` (`src/lib/shopping/trips.ts`) still moves the finisher's
ticked rows onto the trip, but makes one `PurchaseLine` per **kind and
product** (rows with no product count as one group per kind): quantities
summed when their units share a dimension (stored in the larger unit when it
reaches 1), otherwise one line per dimension. Each row keeps its link to the
trip, so line → rows → recipes stays traceable. The receipt step and prices
work on lines as now. Undo of a trip puts every row back unticked, as now.

- Each row gets `purchaseLineId` of the line it went into (data model). Deleting
  a receipt line (`deleteLine()` in `src/lib/shopping/lines.ts`) puts back
  every row pointing at it, not one.
- Rows with and without a quantity in one group make **one** line holding the
  sum of the known quantities, or no quantity when none has one (_my call_,
  from the builder check). The receipt step already asks for the quantity
  bought, so a line that came out short or empty is corrected there, before
  its unit price enters the price history.

## Slices (each one a PR, in order)

1. **Schema and recipe API**: migration (two tables, the column, the name
   index), `/api/recipes` (GET list, POST), `/api/recipes/[id]` (GET, PUT
   with the whole ingredient list, DELETE), validators, tests.
2. **Recipe pages**: list, new, edit, view.
3. **Add to list**: the screen, `POST /api/recipes/[id]/add-to-list`, Undo.
4. **Merged line and trip merge**: grouping in `list-view.ts`, the
   breakdown, group tick and delete, `finishTrip()` merging lines.

Slice 4 also changes the list for hand-added duplicates ("milk" added twice
becomes one line), which is the same rule and wanted.

## Constraints

- Migration additive; Vlad runs it on `prod` before merging slice 1
  (`CLAUDE.md`, migrations). The expression index is in SQL only.
- Every query filters by `session.user.householdId`; every route answers 401
  without a session (`getAuthSession()`), 404 for another household's ids.
- Quantities are not money: `DECIMAL(12,3)`, out through the shopping
  quantity helpers, never `toJsonMoney()`.
- No unique-violation recovery inside `db.$transaction` (`CLAUDE.md`,
  Shopping): a recipe name clash is checked before, or answered as 409.
- Tests never touch a database (`src/tests/setup.ts`).

## Left to the builder

- Exact route payloads and error codes beyond those named here, following
  `handleShoppingError()` and the shopping validators.
- Reordering control for ingredient rows (buttons or drag).
- How many dish names fit on a line before switching to a count.
- Whether the recipe view and the add-to-list screen are one page or a page
  plus a dialog.

## Open questions

None. The builder check (2026-12-04) asked three questions; all three are
answered above as _my call_: the row-to-line link, required kind and
servings, and mixed quantities on one receipt line.
