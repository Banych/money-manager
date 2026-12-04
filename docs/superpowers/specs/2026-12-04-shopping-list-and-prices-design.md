# Shopping list, receipts and price history — design

Date: 2026-12-04. Status: built on the shopping branches. Vlad reviewed an
audit of them against this design on 2026-12-04 and asked for every finding
to be fixed, without a "tick all" button; see "Audit fixes" at the end.
Milestone: Family M2: trial (job 2 of `docs/family-plan.md`, "Plan purchases
and meals"). The brainstorm ran on 2026-12-03/04 with mockups and question
cards; every "Vlad:" line below is an answer from it.

## Intent

The household shops from one shared list. Mostly Vlad's wife adds to it, and
Vlad adds things too. What gets bought should be traceable along one chain:

**recipe → shopping list → shopping trip → transaction → price history**

so that the family can see what was bought for a dish, what each thing cost,
and where it is cheaper ("chicken wings from one or another company/shop, so
we can compare where is cheaper"). Every bought product belongs to a
transaction; nothing priced exists outside the money records.

## Goals

1. A shared household list, editable by both partners from their phones.
2. Finishing a trip logs **one expense transaction** for what was paid,
   right at the shop, the way any expense is logged today.
3. Later, at home, either partner copies item prices from the paper receipt
   onto the trip (Vlad: "Receipt, later"; "any of us").
4. A price history per product, compared **per unit** (per kg, per litre, per
   piece) across brands and shops, so pack sizes don't hide the cheaper one.
5. Recipes (a later slice) point at the same product kinds, so a dish's
   ingredients go onto the list and their purchases can be traced back.

## Non-goals

- Reading receipts automatically (photo/OCR). The trip record leaves room for
  a receipt photo later; nothing reads it now.
- Prices from anywhere but the household's own receipts (no shop catalogues,
  no scraping).
- Currency conversion. Prices are in the trip's account currency and are
  only compared within one currency, as every total in the app is.
- Opening the app from scratch with no signal (an offline app shell). Parked
  for later; slice 1 covers a list that was open before the signal dropped
  (see "Working without signal").
- Stock tracking ("how much rice is left at home").

## Anti-goals

- **A receipt step so heavy the price history stays empty.** Prices are
  optional per line; a trip with no prices is still a valid trip with a
  correct transaction.
- **The transaction disagreeing with what was paid.** The transaction amount
  is always what was paid; item prices never change it.
- **Comparisons split by typos** ("Brand A" vs "brand a "). Products are
  records picked from suggestions, not text retyped on every line.

## Decisions taken in the brainstorm

| Topic                                   | Decision                                                                                                                                                                                                             |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Where prices come from                  | Tick in the shop; log the total after paying; copy prices from the receipt later (Vlad).                                                                                                                             |
| Item prices ≠ total                     | Show the difference and warn, then allow saving (Vlad).                                                                                                                                                              |
| Things bought that were not on the list | Can be added as lines on the receipt step (Vlad).                                                                                                                                                                    |
| Who does the receipt step               | Either partner (Vlad).                                                                                                                                                                                               |
| Product shape                           | Records: category → kind → product (brand + free name) with free tags for variants such as "marinated", "premium" (Vlad: approaches A + C). Pack size is not part of the product; it is the amount on each purchase. |
| What a list item holds                  | A kind, plus optionally a quantity, a specific product and a note (Vlad: "all three").                                                                                                                               |
| Shops                                   | Picked from a household shop list (Vlad).                                                                                                                                                                            |
| Category above the kind                 | Used for grouping the list, spending reports and browsing (Vlad).                                                                                                                                                    |
| Purchase lines live on                  | A separate trip record linked to one transaction (Vlad).                                                                                                                                                             |
| First usable slice                      | List and receipt step together, not the list alone (Vlad).                                                                                                                                                           |
| Both shopping at once                   | Each tick remembers who ticked it; "Finish trip" takes only the finisher's own ticks (Vlad).                                                                                                                         |
| Expense already logged with "+"         | "Finish trip" offers to attach an existing expense instead of logging a new one; one payment per trip (Vlad). Split payments (card + cash) are not supported.                                                        |

## Approaches considered

- **A. Products as records** — category → kind → product(brand, name);
  purchase lines point at a product. Clean comparisons; the first trips
  create products once, then suggestions take over.
- **B. Kind + typed text** — no product table; brand and name typed on each
  line. Fastest to build and type, but typos split products, and fixing that
  later is a data migration.
- **C. Products with free tags** — variants as tags.

**Picked: A with C's tags** (Vlad). Products are records with a free-text
name, and tags add filterable variants on top.

For where lines live: on the transaction directly (one table fewer) or on a
**separate trip record** (picked by Vlad: room for later things such as a
receipt photo, and the list's bought items have somewhere to point).

## Data model

All new tables belong to the household (`householdId`, non-null, indexed),
and every query filters on `session.user.householdId` as accounts do
(household spec). Migrations are additive only: new tables and enums; no
existing column changes. Money is `DECIMAL(14,2)` read as `Prisma.Decimal`
and sent out through `toJsonMoney()` (CLAUDE.md, "Money").

```prisma
enum QuantityUnit {
  G
  KG
  ML
  L
  PCS
}

model ProductCategory {          // "Meat", "Dairy"
  id          String   @id @default(cuid())
  householdId String
  name        String
  sortOrder   Int      @default(0)   // list grouping order (shop sections)
  kinds       ProductKind[]
  @@unique([householdId, name])
}

model ProductKind {              // "Chicken wings": what lists and recipes name
  id          String   @id @default(cuid())
  householdId String
  name        String
  categoryId  String?
  products    Product[]
  @@unique([householdId, name])
}

model Product {                  // Brand A chicken wings, marinated
  id          String   @id @default(cuid())
  householdId String
  kindId      String
  brand       String?            // null = no brand / loose
  name        String?            // free text: "marinated", "premium line"
  tags        String[]           // free tags for filtering
  createdAt   DateTime @default(now())
  @@unique([kindId, brand, name])
}

model Shop {
  id          String   @id @default(cuid())
  householdId String
  name        String
  @@unique([householdId, name])
}

model ShoppingListItem {
  id          String   @id @default(cuid())
  clientId    String?            // set by a phone that added it offline; unique per household, so a resend is a no-op
  householdId String
  kindId      String
  productId   String?            // a specific product, when it matters
  quantity    Decimal? @db.Decimal(12, 3)
  unit        QuantityUnit?
  note        String?
  addedById   String             // User: who added it
  checkedAt   DateTime?          // ticked in the shop
  checkedById String?            // User: who ticked it; a trip takes only its finisher's ticks
  tripId      String?            // set when a trip takes it: off the list
  createdAt   DateTime @default(now())
  @@index([householdId, tripId])
}

model ShoppingTrip {
  id            String   @id @default(cuid())
  clientId      String?            // set by a phone that finished offline; unique per household, so a resend is a no-op
  householdId   String
  shopId        String
  transactionId String?  @unique   // the expense that paid for it
  createdById   String
  createdAt     DateTime @default(now())
  lines         PurchaseLine[]
}

model PurchaseLine {             // one receipt line; the price history row
  id          String   @id @default(cuid())
  householdId String
  tripId      String
  productId   String
  listItemId  String?  @unique
  quantity    Decimal? @db.Decimal(12, 3)
  unit        QuantityUnit?
  price       Decimal? @db.Decimal(14, 2)   // null until the receipt step
  @@index([productId])
}
```

Rules the model carries:

- **Names compare case- and space-insensitively.** Kind, category, shop,
  brand and product names are trimmed and whitespace-collapsed before a
  write; uniqueness is checked case-insensitively (a lower-cased unique
  index or a `citext` column, builder's call). Suggestions match on
  prefix, case-insensitively.
- **Unit price** = `price / quantity` converted to a base unit: per kg (G,
  KG), per litre (ML, L), per piece (PCS). A line without price or quantity
  has no unit price and is left out of comparisons. Units of different bases
  (kg vs pieces) are never compared.
- **The trip's total is the transaction's amount.** It is not stored on the
  trip. The receipt step shows `total − Σ line prices` as the difference.
- **Currency** of every line is the trip transaction's account currency.
  Comparisons group by currency first.
- **Date** of a price is the transaction's date.
- **Deleting the transaction** (the existing delete route) sets
  `transactionId` to null (`onDelete: SetNull`): the trip and its prices
  stay, shown as "payment deleted", and leave comparisons (no currency, no
  date). _My call; reversible._
- **Deleting a list item** that a trip has taken is not possible from the
  list (it is no longer on it); deleting products, kinds, shops or
  categories that are in use is refused (409), as an account with a balance
  is.

## Flows

### 0. Categories, kinds and shops

The migration seeds a starter set of categories for the one household
(Fruit & veg, Meat & fish, Dairy & eggs, Bakery, Pantry, Frozen, Drinks,
Household, Other; _my call_). Creating a kind asks for its category inline
(optional). Renaming, merging and reordering categories, kinds, products
and shops is not in slice 1 (parked; until then, a mistake is fixed by
asking Vlad to edit the row).

### 1. Adding to the list

`/shopping` shows the list grouped by category (by `sortOrder`), items
without a category last. Adding: type a kind ("chick…" suggests "Chicken
wings"), or create it on the spot; optional quantity + unit, product and
note in an expandable row. Each item shows who added it (`authorName()`).
Both partners see changes on refocus (the client's
`refetchOnWindowFocus: 'always'`) and while the page is open, on a short
poll (_my call: 15 s while visible; cheap to change_).

### 2. In the shop

Tick items (`checkedAt`, `checkedById`), untick freely. Ticks are saved
one by one and are idempotent. A tick shows who made it; ticking an item the
other partner has ticked is a no-op, so when both shop at once in different
shops each trip keeps its own items.

### 3. Finishing a trip (at the shop, after paying)

"Finish trip" asks for the shop (from the shop list, or new) and the
payment, in one of two ways:

- **Attach an expense already logged:** it lists the household's expenses
  of the last 2 days that have no trip yet, newest first (_window my call_);
  pick one. Nothing about the transaction changes.
- **Log it now:** account, amount paid, date (now).

One request, in one `db.$transaction`:

1. Log mode: create the expense transaction exactly as
   `POST /api/transactions` does (same validator rules, `roundToCents`,
   `recomputeAccountBalance` under its lock rules), category
   `'Food & Groceries'` from `DEFAULT_CATEGORIES` (_my call_). Attach mode:
   check the transaction is an expense of the household with no trip.
2. Create the trip linked to it (`transactionId` is unique, so an expense
   is never attached twice).
3. Move the finisher's own ticked items onto the trip (an update guarded by
   `tripId IS NULL AND checkedById = me`) and create one unpriced purchase
   line per item, copying its quantity and unit. If no item moved, the whole
   request rolls back with 409 "nothing ticked": a double tap or a second
   phone cannot log the payment twice.

The add-transaction success toast is reused. This keeps the habit test of
the family plan intact: the trip _is_ a logged transaction by its author.

A line needs a product, but a list item may name only a kind. Such a line is
created with the kind's **"unspecified" product** (brand and name null),
which the receipt step lets the user change to a real brand.

**Undoing a trip** (_my call_): while none of its lines has a price, a
trip can be undone. Its items go back on the list, unticked, its lines are
deleted, and, only if the trip logged the expense itself, that expense is
deleted too (with the balance recompute, as the transaction delete route
does). After prices are entered, a trip is only edited, not undone.

### 4. The receipt step (later, either partner)

`/shopping/trips/[id]`: shop, date, account, the amount paid, and a row per
line: product (pick or create a brand/name under the line's kind, tags
optional), quantity + unit, price. Shows the unit price and the last price
for that kind elsewhere ("last time 174.00/kg at Shop Y"). "+ add line" adds
things not on the list (kind → product). Footer: sum of prices, the
difference to the amount paid. Saving with a non-zero difference asks for a
confirmation; saving never changes the transaction. Each line saves on its
own (_my call_), so both partners can work on one receipt without
overwriting each other; the difference confirmation is shown when leaving
the page with a non-zero difference. Trips with unpriced lines are listed
under "Receipts to enter" on `/shopping`.

### 5. Comparing prices

`/shopping/kinds/[id]`: every product of the kind with its latest unit
price per shop, cheapest first, per currency; tags as filters. A product's
page lists its price rows (shop, date, amount, price, unit price), each
linking to its trip and transaction.

### 6. Recipes (later slice)

The recipes spec's `RecipeIngredient` gets a nullable `kindId` (and
`quantity`/`unit` it already plans). "Add to list" creates list items
with a nullable `recipeId` on `ShoppingListItem` (added by that slice),
so a bought line traces back: line → list item → recipe. The recipe-import
spec's "ingredient → product linking" follow-up is answered by this: an
ingredient links to a **kind**, never to a product.

### 7. Spending by product category (later slice)

The sum of priced lines per product category per month and currency, on
`/reports` or beside it. Only priced lines count; the unitemized
difference shows as its own row so totals still match transactions.

### Working without signal (Vlad, 2026-12-04)

Vlad: "tick the whole list if you became offline and when connection is
stable it will be sent". Scope picked on the cards: ticking, unticking,
adding items and finishing a trip all work offline; the list must have been
open before the signal dropped ("first now"); opening the app from scratch
offline is parked ("second later").

- **The phone keeps the last list it loaded** (in `localStorage`, per
  household) and shows it when a request fails.
- **Every change made offline goes into a queue on the phone**, in order:
  tick, untick, add item (with its kind, created on the spot if new), finish
  trip. Each queued change carries a `clientId` made on the phone, so
  sending it twice does nothing the second time. A badge shows "3 changes
  waiting to send".
- **The queue is sent in order** when the browser reports it is online, on
  refocus, and on a retry timer; a change that fails for the network stays
  queued, one the server refuses is dropped and shown.
- **Conflicts on sending:**
  - a tick on an item another trip has already taken is dropped, as is an
    untick of it;
  - a tick on an item the other partner ticked is a no-op (their tick
    stays), as it is online;
  - an item added offline under a kind name that now exists joins that kind
    (names compare case-insensitively);
  - an offline **finish** takes only the finisher's items still free when it
    arrives; if none are, it is refused and the phone keeps the draft and
    says so.
- **Finishing offline** works only as "log it now" (account, amount, shop),
  because attaching needs the list of expenses from the server. The expense
  is created with the **date the trip was finished on the phone**, not the
  date it arrived. Until it is sent, the phone shows the trip as "waiting
  to send", and nothing has reached the balance. The risk of logging the
  same payment twice with "+" is covered by undoing the trip (it has no
  prices yet). The date check of the add-transaction validator (no future
  dates) still applies; a past date is fine.
- **Ticks stay the finisher's own** because the queue sends ticks before the
  finish that follows them.

## Slices (each one a PR, in order)

1. **Schema + list + trips + receipt step** (flows 1–4). The migration
   holds every table above, so later slices add no tables except the recipe
   link. This is the first usable slice (Vlad: list and receipt together).
   It probably splits into three PRs (schema + list API; trip + receipt UI;
   working without signal) that ship to the family together (_my call_:
   offline is the third, so the first two can be checked online first).
2. **Price comparison** (flow 5).
3. **Recipes link** (flow 6), with the recipes spec.
4. **Category spending** (flow 7).

## Constraints

- Ship profile: each slice gets acceptance criteria in its GitHub issue
  (drafted for Vlad's approval; none exist yet).
- Migration to `prod` only by Vlad, by hand, before merging the PR that
  needs it (CLAUDE.md steps). Applying it to `nonprod` is announced first.
- New API routes call `getAuthSession()` and return 401 themselves; every
  id from a request is checked against the household before use (404
  otherwise), as the transaction routes do.
- The trip-finish route writes a transaction and recomputes a balance, so
  it touches capable-tier code paths (`src/lib/transactions/balance.ts`
  lock order) and is reviewed as such.
- Phone first: 44px controls, decimal keypad for prices and quantities
  (`parseAmountInput()`), as the add-transaction form.
- Data export: the CSV export gains a purchase-lines file when slice 1
  ships (CLAUDE.md: "add a column there when the schema gains a field the
  family would want back"). _My call._

## Left to the builder

- Exact page layout and component split, following the existing forms.
- How case-insensitive uniqueness is enforced (index on `lower(name)` vs
  `citext`), including the kind's one "unspecified" product, whose brand
  and name are both null (Postgres treats nulls as distinct in a plain
  unique index).
- Relations and `onDelete` rules the sketch leaves out, within the rules
  above.
- API route shapes under `/api/shopping/…`, following the existing
  validators and `toJsonMoney()`.

## Open questions

None. Signal in the shop was answered on 2026-12-04 (see "Working without
signal"); opening the app from scratch offline is parked.

## Audit fixes (2026-12-04)

An audit of the built branches against this design found gaps. Vlad asked
for all of them to be fixed, except a "tick all" button, which he did not
want. The fixes are on `feat/shopping-entry-fixes` and
`feat/shopping-browse-fixes`:

- The receipt's "Not on the list" form picks a kind as the list does, with a
  category for a new kind, a brand and a variant, a quantity and a price.
- A list item can name a new brand or variant. The server finds or creates
  that product.
- A partner's ticked item cannot be deleted: it is in their basket (409).
- An item added without signal shows in its kind's section.
- The finish dialog offers the most recently used shops before you type.
- Prices are also where kinds are browsed: every kind, by category,
  including kinds that have no price yet.
- A kind's page sets its category and lists every product of the kind.
- "Receipts to enter" lists every waiting trip: the newest five, then "Show
  all".
- A receipt's "last price elsewhere" reads one newest line per kind and unit
  base. The 200-row cap could hide the price of a kind bought rarely.
- `PurchaseLine` gets the `householdId` index the data model asks for.
- An expense that pays for a trip cannot be edited into an income.

**Correction to "Undoing a trip" and "Finishing offline".** Undo keeps the
expense in every case. No column records whether the trip logged the expense
or attached an existing one, so undo cannot tell them apart. That changes
the double-payment case: if the same payment is logged twice (once offline
with "+", once by finishing the trip), undoing the trip does not remove the
second expense. Delete it from Transactions.
