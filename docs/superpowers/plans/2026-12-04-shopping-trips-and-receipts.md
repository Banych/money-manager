# Shopping trips and the receipt step — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish a trip from the list (log the payment, or attach an expense
already logged), undo a trip without prices, and the receipt step: per-line
product, quantity and price, extra lines, the difference to what was paid,
and the unit price with the last price elsewhere.

**Architecture:** Routes under `src/app/api/shopping/trips/`,
`/api/shopping/lines/`, `/api/shopping/shops`, `/api/shopping/products`
and `/api/shopping/expenses`. The trip write lives in
`src/lib/shopping/trips.ts` (one `db.$transaction`, reusing
`recomputeAccountBalance` and `lockTransactionForWrite`); find-or-create of
shops and products follows `findOrCreateKind` (on `db`, outside any
transaction, re-read after P2002), except the kind's "unspecified" product
inside the finish transaction, which is inserted with `createMany({
skipDuplicates: true })` (`ON CONFLICT DO NOTHING` does not abort the
transaction). Unit prices and the receipt difference are pure functions in
`src/lib/shopping/prices.ts`. Pages: a finish dialog on `/shopping`, "Receipts
to enter" there, and `/shopping/trips/[id]`.

**Tech Stack:** as PR 1 and PR 2.

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
(flows 3–5). Builds on `feat/shopping-list-page`.

## Global Constraints

- The trip's total is its transaction's amount; nothing about the
  transaction changes on the receipt step.
- Finishing logs the expense exactly as `POST /api/transactions` does:
  `createTransactionValidator` rules (amount 0.01–1,000,000, an ISO date
  with offset, not in the future), `roundToCents`, `recomputeAccountBalance`
  inside the same `db.$transaction`; category `'Food & Groceries'`,
  description the shop's name.
- Attaching: the expense must be the household's (`lockTransactionForWrite`),
  `EXPENSE`, and have no trip (409 `'Already attached'`).
- The finisher's own ticked items only (`checkedById = me`, `tripId IS
NULL`, `checkedAt IS NOT NULL`); none moved → the whole write rolls back,
  409 `'Nothing ticked'`.
- `clientId` on a trip: a known one answers 200 with that trip.
- **Undo (ruling, reversible):** while no line has a price, a trip can be
  undone: items back on the list unticked, lines and trip deleted. The
  expense is **kept** (the spec deleted one the trip had logged; that needs a
  "logged by the trip" column the migration does not have, and the shared
  `nonprod` must not get a second migration without Vlad). The undo answer
  says so, and the UI tells the user to delete it from Transactions if it
  was wrong.
- Prices: `DECIMAL(14,2)` via `roundToCents`, out through `toJsonMoney()`;
  quantities keep 3 decimals (never `toJsonMoney`).
- Unit price per kg (G, KG), per litre (ML, L), per piece (PCS); a line
  without price or quantity has none; different bases never compare.
- Every id from a request is checked against the household (404).
- No unique-violation recovery inside a transaction (CLAUDE.md, Shopping).

## Review Focus

1. **A double tap on Finish** must log one expense → `finishTrip` test
   `rolls back when nothing is ticked` and the clientId replay test.
2. **Attaching an expense another trip already has** → 409, nothing moved.
3. **A price of 0.005** rounds to 0.01 and never sends a Decimal string to
   the client → line PATCH test.
4. **Unit price of 500 g at 4.50** is 9.00/kg; 0 quantity never divides →
   `unitPrice` tests.
5. **Undo after a price was entered** → 409, nothing changes.

---

### Task 1: Unit prices and the receipt difference

**Files:** Create `src/lib/shopping/prices.ts`; Test `src/tests/lib/shopping/prices.test.ts`.

**Produces:** `unitPrice(price: number | null, quantity: number | null, unit: QuantityUnit | null): { value: number; per: 'kg' | 'L' | 'pcs' } | null`
(G and ML convert to kg and L; rounded to cents; null without price,
quantity or unit, or with quantity 0);
`receiptTotals(paid: number, prices: (number | null)[]): { itemsTotal: number; difference: number; unpriced: number }`
(cents, `difference = paid − itemsTotal`); `formatUnitPrice(value, per, currency)` →
"€9.00/kg" via `formatMoney`.

- [ ] Tests: 4.50 for 500 G → 9/kg; 1.99 for 1 L → 1.99/L; 3.00 for 6 PCS →
      0.5/pcs; 250 ML at 1.25 → 5/L; null price/quantity/unit → null; 0 →
      null; totals with nulls; float sums (0.1 + 0.2) to cents. RED, GREEN,
      commit `feat(shopping): add unit prices and receipt totals`.

### Task 2: Shops and products, found or created

**Files:** Create `src/lib/shopping/shops.ts`, `src/lib/shopping/products.ts`;
Tests beside them.

**Produces:** `findOrCreateShop(client, householdId, name): Promise<Shop>`
(as `findOrCreateKind`); `findOrCreateProduct(client, householdId, kindId,
{ brand?: string | null; name?: string | null; tags?: string[] }): Promise<Product>`
— brand and name normalised, '' → null; matched case-insensitively with
`escapeLikePattern`, null matching null; tags set on create only; P2002 →
re-read. `ensureUnspecifiedProducts(tx, householdId, kindIds): Promise<Map<kindId, productId>>`
— `createMany({ data, skipDuplicates: true })` then `findMany` (safe inside
a transaction).

- [ ] Tests with `vi.fn()` clients, including null-brand matching and the
      P2002 re-read; RED, GREEN, commit.

### Task 3: Validators

**Files:** Modify `src/lib/validators/shopping.validator.ts`; Test beside it.

**Produces:** `finishTripValidator`: `{ clientId?; shopId? | shopName? (exactly
one); payment: { mode: 'attach', transactionId } | { mode: 'log', accountId,
amount, date } }` (log amount/date with the transaction validator's rules,
reused from `transaction.validator.ts`, not copied);
`updateLineValidator`: `{ brand?, name?, tags?, quantity?, unit?, price? }`
(nullable to clear; quantity and unit together; price 0–1,000,000, cents);
`addLineValidator`: `{ kindId? | kindName?, brand?, name?, quantity?, unit?, price? }`.

### Task 4: Finish and undo

**Files:** Create `src/lib/shopping/trips.ts`, `src/app/api/shopping/trips/route.ts`,
`src/app/api/shopping/trips/[id]/route.ts`; Tests.

**Produces:** `finishTrip(db, { householdId, userId, input }): Promise<{ tripId: string; created: boolean }>`
and `undoTrip(db, householdId, tripId): Promise<void>` with errors
`ShoppingNotFoundError` and `ShoppingConflictError(message)` (409).
`POST /api/shopping/trips` → 201 `{ id }` (200 for a known clientId);
`GET /api/shopping/trips` → trips with unpriced lines ("Receipts to
enter"); `GET /api/shopping/trips/[id]` → the receipt; `DELETE` → undo.

- [ ] Tests with a fake transaction client: log mode creates the expense
      (validator rules, `roundToCents`, category, description) and calls
      `recomputeAccountBalance`; attach mode locks with
      `lockTransactionForWrite`, refuses income (400) and an expense with a
      trip (409); the move is `updateMany` guarded by `checkedById`,
      `tripId: null`, `checkedAt: { not: null }`; the test named "rolls
      back when nothing is ticked" (409, thrown inside the transaction); lines get the item's
      product or the kind's unspecified one and copy quantity and unit; a
      clientId replay answers the stored trip; undo refuses a priced trip
      (409) and otherwise unticks items, clears `tripId`, deletes the trip.

### Task 5: Receipt reads and line writes

**Files:** Modify `src/lib/queries/shopping.ts`; Create
`src/app/api/shopping/lines/[id]/route.ts`,
`src/app/api/shopping/trips/[id]/lines/route.ts`,
`src/app/api/shopping/shops/route.ts`, `src/app/api/shopping/products/route.ts`,
`src/app/api/shopping/expenses/route.ts`; Tests.

**Produces:** `getTripReceipt(householdId, tripId): Promise<TripReceiptJson | null>`
(shop, date, paid amount, account name and currency or null when the
payment was deleted, lines with kind, product, quantity, unit, price, unit
price and the last price for that kind at another shop);
`getPendingTrips(householdId)`; `getAttachableExpenses(householdId, now)`
(EXPENSE, no trip, date within 2 days, newest first, 20);
PATCH a line (product by brand/name under the line's kind, quantity, unit,
price); DELETE a line; POST an extra line; GET shops; GET products of a kind.

### Task 6: Pages

- `/shopping`: "Finish trip" (shown when you have ticked items) opens a
  dialog: shop (pick or type), "Attach an expense already logged" (list) or
  "Log it now" (account, amount with the decimal keypad); after finishing,
  go to the receipt. "Receipts to enter" lists pending trips.
- `/shopping/trips/[id]`: header (shop, date, paid, account), one row per
  line (brand with suggestions of the kind's products, name, quantity and
  unit, price; saved per line), the unit price and the last price
  elsewhere, "+ Add line", the footer (items total, difference with a
  warning when not zero), "Undo trip" while nothing is priced, "Done"
  (confirms when the difference is not zero).
- The add form gains the optional product (spec flow 1) once a kind is
  picked and has products.
- Landing and sign-in pages list the shopping list (it ships now).

### Task 7: Verify, real target, docs, review loop

As plan 2's Task 5, plus a real trip on `nonprod` through the API with a
`Smoke` account (log mode, attach mode, a priced line, undo), cleaned up.
