# Transfers between accounts — design

Date: 2026-12-07. Status: **approved by Vlad** (2026-12-07: all eight
"My calls" kept as written). Drafted and self-approved in his overnight
mode the same day, reviewed by an Opus reviewer (see the end). Every call
below marked "my call" is revisitable; the data shape is the one choice that
is expensive to reverse, and nothing reaches `prod` until Vlad runs the
migration himself.
Origin: Vlad, 2026-12-07: "plan balance check and transfers between accounts
as two separate PRs", balance check first. The parking lot has carried
transfers since the Revolut import (2026-12-06), which skipped 34 own-money
moves because the app had no way to record them.

## Why

Money moved between two of the household's accounts (cash withdrawn from the
bank, savings topped up, a card topped up) is neither spending nor income.
Today it can only be typed as an expense on one account and an income on the
other. That keeps both balances right, but Home, the Report, the week strip
and the day totals then count it twice, once as spending and once as income,
and the trial's "correct numbers" half reads wrong spending. Or it is
skipped, as on the Revolut import, and the balances drift until someone
fudges an opening balance.

## Goals

1. A person records a transfer in one step: from account, to account,
   amount, date, optional note. Both balances change; nothing is counted as
   spending or income anywhere.
2. Between accounts of different currencies (EUR → PLN), the person types
   the amount sent and the amount received; the app does no conversion.
3. Each account's entry list shows its side of the transfer ("To Savings",
   "From Bank"), with the amount signed by direction, and the balance line,
   balance check and success test keep working unchanged.
4. A transfer can be corrected (amounts, date, note) and deleted as one
   thing; its two sides never drift apart.
5. The transaction CSV shows which rows are transfer sides and pairs them.

## Non-goals

- No transfers to anything outside the household's accounts (a payment to
  a person stays an expense).
- No fees as part of a transfer: a fee is its own expense (my call).
- No changing a transfer's accounts after it is saved: delete it and record
  it again (my call; rare, and moving one side breaks the pair).
- No offline queue for transfers (as recipes).
- No import of past moves (the Revolut account's skipped moves stay a manual
  job, after this ships).

## Anti-goals

- A transfer never shows in any spending or income figure: Home's hero,
  bars, comparison and latest entries, the Report, the week strip, the
  Spending day totals, an account's "Money in / out", the trial's habit
  count.
- One side of a transfer is never edited, moved, retyped or deleted alone:
  the plain entry routes refuse it.
- No balance formula changes: `openingBalance + Σ income − Σ expense` still
  holds over every row, so `balance.ts`, `dailyBalances()`, the balance
  check and the success test need no change.

## Approaches considered

All three keep a transfer between two accounts of the household and change
both balances. Taking "100 € from Bank to Cash" through each:

1. **Two ordinary entries linked by a `Transfer` row.** Bank gets an
   EXPENSE of 100, Cash an INCOME of 100, and a `Transfer` row points at
   both. Balances, daily balances and the balance check work unchanged;
   the six queries that sum spending or income add one condition ("not a
   transfer side"). Cross-currency is natural: each side has its own amount.
   **Picked (my call).**
2. **A third `TransactionType`, TRANSFER, with a counterpart account.** One row, but 28 source files read `TransactionType`, the balance formula has to learn
   it (and both accounts' recomputes read rows from two directions), and a
   cross-currency transfer needs a second amount column. Larger, riskier.
3. **Transfers in their own table, outside `Transaction`.** Nothing is
   counted wrongly by accident, but every balance path, `dailyBalances()`,
   the account entry lists and the CSV must merge two sources. Largest.

## Data

New model `Transfer` (migration `<timestamp>_transfers`, additive only):

- `id` cuid; `householdId` → Household (Cascade); `userId` → User, who
  recorded it (Cascade, as `Transaction.userId`); `createdAt`.
- `outId String? @unique` → Transaction (the EXPENSE side),
  `onDelete: SetNull`; `inId String? @unique` → Transaction (the INCOME
  side), `onDelete: SetNull`. Back relations on `Transaction`:
  `transferOut Transfer? @relation("TransferOut")` and
  `transferIn Transfer? @relation("TransferIn")`.
- Why nullable with SetNull: deleting an account (allowed at a zero balance,
  which often follows a transfer out of it) cascades its entries; the other
  side must stay a transfer side (still excluded from totals), now showing
  "From a deleted account". A `Transfer` with both sides gone is deleted by
  the account delete in the same transaction (my call).

A transfer side is a plain `Transaction`: `type` EXPENSE (out) or INCOME
(in), `category` **null** (so report links, which only cover named
categories, keep equalling the list's sum), `description` the note,
`date` the transfer's date (both sides the same), `userId` the recorder.

"Is a transfer side" is
`NOT { transferOut: { is: null }, transferIn: { is: null } }`. The helpers
`notTransferSide` (the inner pair) and `isTransferSide` live in
`src/lib/transactions/transfer-side.ts`, which imports no `db`: the success
test loads its module through jiti with its own client and must not create
another from the environment. They are the only spelling of it. A side
stays a side after its partner is gone: its own foreign key on the
`Transfer` row is still set.

Never link an existing row as a side: a `Transfer` is inserted only with
the two sides its own transaction just created. That keeps
`lockTransactionForWrite()`'s reasoning true (a `Transfer` insert takes
`FOR KEY SHARE` only on rows no one else can hold yet); its comment, which
names `ShoppingTrip.transactionId` as the only key to a transaction row, is
updated to name the two new ones, and `lockAccountForDelete()`'s comment
gains the account delete's order (see the lock order below).

## API

- `POST /api/transfers` with `{ fromAccountId, toAccountId, amount,
receivedAmount?, date, description? }` → 201 with the transfer (both
  sides). 400 when the accounts are the same, when `receivedAmount` is
  missing for different currencies or present (and different) for the same
  currency, or for the usual amount and date rules (the create validator's).
  404 for an account outside the household. Writes in one
  `db.$transaction`: both accounts locked in id order with
  `lockAccountForBalanceWrite()`, their currencies read **under the lock**
  and the amounts validated against them (a concurrent currency change on an
  account with no entries cannot slip in), the two sides inserted, the
  `Transfer` inserted, both accounts recomputed.
- `GET /api/transfers/[id]` → the transfer, 404 outside the household.
- `PUT /api/transfers/[id]` with any of `amount`, `receivedAmount`, `date`,
  `description` (`''`/`null` clears it) → 200 with the transfer. Lock order:
  read the `Transfer` row unlocked; lock its side rows by id (`FOR UPDATE`,
  as `lockTransactionForWrite()`); then lock the `Transfer` row (`FOR
UPDATE`) and compare its `outId`/`inId` with the rows just locked (a
  difference is the 409 below); then their accounts by id
  (`lockAccountForBalanceWrite()`); then the currencies read **under those
  locks** (as the transaction move does) and validated; then the update and
  the recomputes. Entry rows always come before the `Transfer` row: an
  account delete holds its entries and then, through the SetNull cascade,
  the `Transfer` row, so the opposite order would deadlock (found by the
  plan check). Same-currency transfers keep both amounts equal.
- `DELETE /api/transfers/[id]` → 204: the same locks, then the `Transfer`
  row deleted first (so no SetNull fires on it), then the sides, then the
  recomputes.
- **A half transfer** (one side's account deleted, its key now null) can be
  read, deleted, and edited on the side that remains (its amount, the date,
  the note; `receivedAmount` is refused). A side that was there when the
  route read the row but is gone under the lock (an account delete won the
  race) answers **409** `{ error: 'TransferChanged' }` (the `Transfer` row, locked
  after the sides, no longer names the ids that were read), and nothing is written; a `Transfer` row already gone under its lock
  (a concurrent delete won) is a 404. Only accounts that still exist are
  recomputed.
- Shape: `TransferJson` = `{ id, date, description, by, out: Side | null,
in: Side | null }`, `Side` = `{ transactionId, accountId, accountName,
currency, amount }` (numbers through `toJsonMoney()`), in
  `src/lib/queries/transfers.ts`.
- The plain entry routes refuse a transfer side with **409** and
  `{ error: 'TransferSide', transferId }`, checked under the row lock:
  `PUT` and `DELETE /api/transactions/[id]`, and a trip's "attach an existing expense" (`finishTrip()`, 409 through
  `ShoppingConflictError` "A transfer cannot pay for a trip", without a
  `transferId`); `getAttachableExpenses()` leaves sides out.
- `DELETE /api/accounts/[id]` (on `fix/auth-and-delete-race`, locking the
  account's entries first) also deletes `Transfer` rows left with both
  sides null, in the same transaction.

## Where sides are left out, and where they show

The rule: household-wide spending and income figures leave sides out; one
account's own figures count them (from the account's side a top-up is money
in; my call).

- **Left out:** `getTransactionTotals` and `getCategoryTotals` (Home's hero,
  bars, comparison; the Report and its trend), `getWeekTotals`, and the
  Spending day totals when the list has no `accountId`. Home's latest
  entries leave them out through a new `getAllTransactions` option,
  `excludeTransfers` (my call: Home is about spending).
- **The type chips:** `transactionListWhere()` adds `notTransferSide` when
  `type` is set, so the Expenses and Income lists, their day totals and the
  report links agree (my call). Unfiltered, the Spending list shows sides.
- **Counted:** the account page's entries, day totals and "Money in / out"
  (`getAccountMonthTotals`); every balance path.
- **Success test:** the habit count leaves out the in side only
  (`transferIn: { is: null }`): a transfer is one entry. Its balance sums
  (the groupBy feeding `balanceReport`) keep every row.
- **Shopping:** `getAttachableExpenses()` leaves sides out; `finishTrip()`
  refuses to attach one (409), checked under the row lock.

## Screens

- **Recording.** The "+" form's type toggle gets a third button (the form's
  kind is `TransactionType | 'TRANSFER'`, a UI-only type in
  `transaction-entry.ts`; `TRANSFER` never reaches a transaction route),
  **Transfer** (Expense · Income · Transfer). Transfer shows From and To
  account selects (To leaves out From), the amount, and, when the two
  currencies differ, "Received (PLN)". No category. Saving posts
  `/api/transfers`; the toast says "Moved €100.00 to Savings." The account
  page gets a **Move money** link that opens the form with Transfer and
  From set (`/transactions/new?type=TRANSFER&from=<id>`). My call.
- **A side in a list** (`entry-row.tsx`): title "To Savings" / "From Bank"
  (or "From a deleted account"), the note under it, the amount signed by
  direction in the neutral text colour (not the income green), no category
  tile; a two-arrow icon instead.
- **Details page** for a side: "Transfer", both accounts and amounts, the
  date, who recorded it; **Edit transfer** and **Delete transfer** (one
  confirm deletes both sides). The plain Edit and Delete are not shown, and
  both edit pages for a side (`/transactions/[id]/edit` and the
  `@editTransactionModal` route) redirect to the transfer edit. The list
  item gains `transfer: { id, direction: 'out' | 'in', otherAccountName:
string | null } | null` (null other name: "a deleted account").
- **Transfer edit** (`/transfers/[id]/edit`, plain page, no modal): amount,
  received amount when currencies differ, date, note.

## CSV

`GET /api/export/transactions` gains a `transfer` column: the transfer's
id on both sides, empty otherwise.

## Constraints

- Money in `Decimal` on the server, `roundToCents()` on the way in,
  `toJsonMoney()` on the way out (CLAUDE.md, Money).
- The migration only adds a table, two unique nullable columns' worth of
  foreign keys on the new table, and indexes: old code keeps working against
  it before the merge. Vlad runs it on `prod` before merging the PR whose
  code needs it (`scripts/migrate-prod.sh`), with a checks file
  `scripts/migration-checks/<name>.cjs`.
- Lock order for every transfer write: transaction rows by id, then the
  `Transfer` row, then accounts by id. The account delete is the one path in
  another order (its entries, then the account, then any `Transfer` row through
  its SetNull cascade); that is safe because every writer of a `Transfer` row
  holds its sides first, so do not "fix" the delete, and never lock a
  `Transfer` row without its sides already held.
- Written on Opus (capable tier or the same locks): `src/app/api/transactions/**`,
  `src/app/api/accounts/[id]/route.ts`, `src/app/api/transfers/**`,
  `src/lib/transfers/**`, and `balance.ts` (the comment update).
- Two PRs (ship profile, past ~10 files): **A** the data, the transfer
  routes, the refusals and every exclusion (no UI change but the CSV); **B**
  the screens. A ships safely alone: only the API can create a transfer, and
  no screen calls it.
- PR A updates CLAUDE.md's smoke cleanup recipe: a transfer side answers
  409 to `DELETE /api/transactions/[id]`; delete it with
  `DELETE /api/transfers/[id]`.
- The migration's checks file asserts: before, no `Transfer` table; after,
  the table, its unique indexes on `outId` and `inId`, and its four foreign
  keys (household, user, out, in) with the delete rules above.

## Left to the builder

The exact icon; the wording of the 409's message on the client (the
details page already hides the plain actions); whether the transfer edit
reuses the add form's parts.

## My calls (for Vlad to check)

1. Two linked entries (approach 1) over a new type.
2. No fee field; fees are their own expense.
3. A transfer's accounts are fixed once saved.
4. Home's latest entries and the habit count leave transfers out (the
   habit counts one per transfer).
5. Spending's type chips leave transfers out; the unfiltered list shows
   them.
6. A "Transfer" button on the "+" form, and "Move money" on the account
   page.
7. Deleting an account keeps the other side as a transfer from or to "a
   deleted account", and that half transfer stays editable.
8. An account's own figures (entries, day totals, Money in / out) count
   transfers; household-wide figures do not.

## Review

Plan check, 2026-12-07 02:30, found that the lock order first written here
(the `Transfer` row before its sides) deadlocks with an account delete's
SetNull cascade; the API section now locks the sides first. The trip refusal's
body was aligned with the plan.

Opus review, 2026-12-07 02:23, verdict CHANGES; all eight findings folded
in above:

- the half transfer and the lost-race 409;
- the chip rule moved into `transactionListWhere()`, plus `excludeTransfers`;
- the helper module without `db`, and the habit count's own condition;
- currencies read under the lock;
- the lock comment and the delete order;
- the Opus file list;
- the counts;
- the smoke recipe.

Its two questions for Vlad became my calls 7 and 8. The reviewer confirmed:

- the Prisma condition works (same shape as `shoppingTrip: { is: null }`);
- no summing or writing path is missed;
- the balance check needs no change;
- the lock order holds for every transfer write; the account delete is the
  one named other order, and safe (see the lock order above).

**Self-approved overnight** on that basis.
