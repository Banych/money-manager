# Transfers between accounts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record money moved between two household accounts as one transfer:
two linked entries that change both balances and count in no spending or
income figure.

**Architecture:** A `Transfer` row links an EXPENSE side and an INCOME side
(ordinary `Transaction` rows, category null). Balance paths are untouched.
Household-wide totals add one condition, `notTransferSide`; the plain entry
routes refuse a side; new `/api/transfers` routes create, edit and delete
both sides under the usual lock order.

**Tech Stack:** Next.js 15 App Router, Prisma 6.19 on Postgres, zod 4,
React Query 5, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-07-transfers-design.md`
(self-approved overnight 2026-12-07). Read it first.

**Status:** self-approved overnight (2026-12-07) after the plan-checker; see
the end. Vlad approved the spec's calls the same day and split PR A in two
(it was ~26 files): **A1**, Tasks 1–4 on `feat/transfers-schema`, carries
the migration (run on `prod` before A1 merges); **A2**, Tasks 5–8 on
`feat/transfers-api`, is cut from `master` after A1 merges.

## Global Constraints

- **Branch start:** PR A is cut from `master` **after** `feat/balance-check`
  and `fix/auth-and-delete-race` have merged. It edits
  `lockAccountForDelete()`'s caller and the success test those branches
  change. PR B is cut from `master` after PR A merges.
- Money: `Prisma.Decimal` on the server, `roundToCents()` on the way in,
  `toJsonMoney()`/`moneyToNumber()` on the way out (CLAUDE.md, Money).
- Lock order for every transfer write: transaction rows by id, then the
  `Transfer` row, then accounts by id. The account delete is the one path in
  another order (its entries, then the account, then any `Transfer` row through
  its SetNull cascade); that is safe because every writer of a `Transfer` row
  holds its sides first, so do not "fix" the delete, and never lock a
  `Transfer` row without its sides already held.
- Opus (main session or `implementer-capable`) for `src/app/api/transactions/**`,
  `src/app/api/accounts/[id]/route.ts`, `src/app/api/transfers/**`,
  `src/lib/transfers/**`, `src/lib/transactions/balance.ts`.
- The migration is additive only, so old code runs against it. Vlad applies
  it to `prod` with `scripts/migrate-prod.sh` before merging PR A.
- Tests never touch a database (`src/tests/setup.ts`); route tests mock
  `@/lib/db` and `@/lib/auth` as `src/tests/api/transactions.id.route.test.ts`
  does.
- Verify per task: `yarn lint`, `yarn format:check`, `yarn type-check`,
  `yarn test` (in parallel), and `yarn build` at the end of each PR (not
  beside `type-check`).

## Review Focus

1. A side edited, moved, retyped or deleted through `/api/transactions/[id]`
   must answer 409 `TransferSide`, checked under the row lock (Task 7).
2. A transfer created between accounts of different currencies without
   `receivedAmount`, or the same currency with a different one: 400 (Task 5).
3. An account delete that leaves a half transfer: the other side stays out
   of household totals and shows "a deleted account"; a transfer with both
   sides gone is deleted (Tasks 5, 7).
4. The Expenses chip's list sum equals its day totals and the report's
   category link with transfers present (Task 3).
5. A transfer edit racing an account delete: 409 `TransferChanged`,
   nothing written (Task 5).

---

## PR A — data, API, exclusions (branch `feat/transfers-api`)

### Task 1: Schema, migration, checks

**Files:**

- Modify: `prisma/schema.prisma` (model `Transfer`; relations on
  `Household`, `User`, `Transaction`)
- Create: `prisma/migrations/20261208120000_transfers/migration.sql`
- Create: `scripts/migration-checks/20261208120000_transfers.cjs`
- Test: `src/tests/lib/transfers-migration.test.ts`

**Interfaces:**

- Produces: `model Transfer { id String @id @default(cuid()); householdId
String; household Household @relation(onDelete: Cascade); userId String;
user User @relation(onDelete: Cascade); outId String? @unique; outSide
  Transaction? @relation("TransferOut", fields: [outId], references: [id],
onDelete: SetNull); inId String? @unique; inSide Transaction?
@relation("TransferIn", …, onDelete: SetNull); createdAt DateTime
@default(now()); @@index([householdId]) }`; `Transaction.transferOut
Transfer? @relation("TransferOut")`, `Transaction.transferIn Transfer?
@relation("TransferIn")`; `Household.transfers`, `User.transfers`.

- [ ] **Step 1: Write the failing migration test**, modelled on
      `src/tests/lib/account-checks-migration.test.ts` (on `master` once the
      balance check merges): reads the SQL file and asserts
      `CREATE TABLE "Transfer"`, `CREATE UNIQUE INDEX "Transfer_outId_key"`,
      `CREATE UNIQUE INDEX "Transfer_inId_key"`, the four foreign keys with
      `ON DELETE SET NULL` on `outId`/`inId` and `ON DELETE CASCADE` on
      `householdId`/`userId`, and no `DROP`, `ALTER COLUMN`, `RENAME`, or
      `ALTER TABLE` of an existing table other than `ADD CONSTRAINT` on
      `"Transfer"`.
- [ ] **Step 2: Run it**: `yarn vitest run src/tests/lib/transfers-migration.test.ts`, expect FAIL (no file).
- [ ] **Step 3: Edit the schema and generate the SQL offline**:
      `git show origin/master:prisma/schema.prisma > <scratch>/old.prisma`, then
      `yarn prisma migrate diff --from-schema-datamodel <scratch>/old.prisma
--to-schema-datamodel prisma/schema.prisma --script` into the migration
      file (no database touched; never `migrate dev`: it would drop the
      `lower(name)` indexes). `yarn prisma generate`.
- [ ] **Step 4: Write the checks file** like
      `scripts/migration-checks/20261207120000_account_checks.cjs`: `before`
      asserts no `Transfer` table; `after` asserts the table, both unique
      indexes and the four foreign keys with their delete rules (from
      `information_schema.referential_constraints`).
- [ ] **Step 5: Run the test; PASS.** Apply on `nonprod`:
      `node --env-file=.env scripts/migration-checks/20261208120000_transfers.cjs before`,
      `yarn prisma migrate deploy`, then `… after`; record both outputs.
- [ ] **Step 6: Commit** `feat(transfers): add the transfer table`.

### Task 2: The transfer-side condition

**Files:**

- Create: `src/lib/transactions/transfer-side.ts`
- Test: `src/tests/lib/transactions/transfer-side.test.ts`

**Interfaces:**

- Produces: `export const notTransferSide: Prisma.TransactionWhereInput =
{ transferOut: { is: null }, transferIn: { is: null } }`;
  `export const isTransferSide: Prisma.TransactionWhereInput = { NOT:
notTransferSide }`; `export const notTransferInSide = { transferIn: { is:
null } }`. No import of `@/lib/db`.

- [ ] **Step 1: Test** `"is the pair of null back relations"`:
      `expect(notTransferSide).toEqual({ transferOut: { is: null }, transferIn:
{ is: null } })`; `"isTransferSide negates it"`; and `"imports no db"`:
      read the file's text, `expect(text).not.toContain("@/lib/db")`.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Commit** `feat(transfers): name the transfer-side condition`.

### Task 3: Leave sides out of household totals

**Files:**

- Modify: `src/lib/queries/transactions.ts` (`transactionListWhere`,
  `getDayTotals`, `getAllTransactions`, `getWeekTotals`,
  `getTransactionTotals`, `getCategoryTotals`, and the includes of both
  `getAllTransactions` and `getAccountTransactions`, which also returns
  `TransactionListItem`)
- Modify: `src/lib/queries/shopping-trips.ts` (`getAttachableExpenses`)
- Modify: `src/app/dashboard/page.tsx` (latest entries pass
  `excludeTransfers: true`)
- Test: `src/tests/lib/queries/transactions.days.test.ts`,
  `transactions.totals.test.ts` (it holds the `getCategoryTotals` and
  `getTransactionTotals` tests), `transactions.week.test.ts`,
  `shopping-trips.test.ts`

**Interfaces:**

- Consumes: Task 2's `notTransferSide`.
- Produces: `TransactionListParams` gains `excludeTransfers?: boolean`;
  `TransactionListItem` gains `transfer: { id: string; direction: 'out' |
'in'; otherAccountName: string | null } | null`, built by
  `toListTransfer(row)` (exported, pure) from an include of
  `transferOut: { select: { id, inSide: { select: { account: { select: { name } } } } } }`
  and the mirror for `transferIn`.

- [ ] **Step 1: Tests** (each asserts the `where` handed to the mocked
      `db` call, as the existing tests in those files do):
  - `transactionListWhere({ householdId, type: 'EXPENSE' })` contains
    `transferOut: { is: null }` and `transferIn: { is: null }`; without
    `type` it contains neither.
  - `getAllTransactions({ …, excludeTransfers: true })` passes them; day
    totals (`timeZone` given) pass them when `accountId` is absent, and
    not when it is present.
  - `getWeekTotals`, `getTransactionTotals`, `getCategoryTotals` pass
    them always.
  - `getAttachableExpenses` passes them.
  - `toListTransfer` returns `{ id: 't1', direction: 'out',
otherAccountName: 'Savings' }` for an out side, `'in'` with the out
    side's account name for an in side, `otherAccountName: null` when the
    other side is gone, and `null` for a plain entry.
- [ ] **Existing exact assertions to update** (they go red by design, not
      as regressions): `transactions.days.test.ts` (the `transactionListWhere`
      with `type: EXPENSE` `toEqual`, and the day-totals `AND` of two elements
      without `accountId`), `transactions.totals.test.ts` (the `getCategoryTotals`
      and `getTransactionTotals` `where`), `transactions.week.test.ts` (the exact
      `AND`). Add the pair to each.
      Guard that must stay green: `transactions.totals.test.ts`'s "filters like
      the transaction list a category's link opens" (the report's `where`
      equals the list's), which holds only with the pair at the top level in
      both.
      The "without `type` it contains neither" and "with `accountId`" cases are
      guards: they pass before the change.
- [ ] **Step 2: Run; FAIL.**
- [ ] **Step 3: Implement.** `transactionListWhere()` puts the pair at the
      top level when `type` is set; `getWeekTotals` then gets it through its
      `AND[0]` (its `type` is always set by `weekStripType()`), so it adds no
      element of its own: assert `AND[0]` contains the pair. `getDayTotals`
      gains a parameter `excludeTransfers: boolean`, which `getAllTransactions`
      sets to `!accountId && !type` (with `type` the list's where has the pair
      already), and appends the pair as the **last** `AND` element, after the
      date (the existing `AND[0]` assertions stay green:
      `transactions.days.test.ts:86` and `transactions.route.test.ts:214`;
      add `src/tests/api/transactions.route.test.ts` to this task's run). `getTransactionTotals`
      and `getCategoryTotals` put it at the top level of their `where`. Do **not** add it to
      `getAccountMonthTotals` or any balance path.
- [ ] **Step 4: Run; PASS.** Run the whole suite.
- [ ] **Step 5: Commit** `feat(transfers): keep transfers out of totals`.

### Task 4: The success test's habit count

**Files:** Modify `src/lib/trial/success-test.ts` (`readSuccessTest`'s
`entries` read); Test `src/tests/lib/trial/success-test.test.ts`.

- [ ] **Step 1: Test** `"counts a transfer once in the habit"`: the mocked
      `transaction.findMany` for entries is called with a `where` containing
      `transferIn: { is: null }` (update the existing exact `toEqual` on that
      `where`, from `feat/balance-check`), and, as a guard that passes before the
      change, the `groupBy` feeding `balanceReport` has no transfer condition.
- [ ] **Step 2–4:** fail, import `notTransferInSide` from Task 2's module,
      pass.
- [ ] **Step 5: Commit** `feat(trial): count a transfer once`.

### Task 5: Transfer writes and reads (Opus)

**Files:**

- Modify: `src/lib/validators/transaction.validator.ts` (export
  `pastTransactionDate` and an `amountSchema` built from the create amount's
  rules, used by the create validator itself)
- Create: `src/lib/validators/transfer.validator.ts`
- Create: `src/lib/transfers/transfers.ts`
- Create: `src/lib/queries/transfers.ts`
- Modify: `src/lib/transactions/balance.ts` (comments only: on
  `lockAccountForDelete()`, the order in Step 5; on
  `lockTransactionForWrite()`, name `Transfer.outId` and
  `Transfer.inId` beside `ShoppingTrip.transactionId`, and the rule
  "never link an existing row as a side")
- Test: `src/tests/lib/transfers/transfers.test.ts`,
  `src/tests/lib/validators/transfer.validator.test.ts`

**Interfaces:**

- Produces:

  - `createTransferValidator`: `{ fromAccountId: string; toAccountId:
string; amount: amountSchema; receivedAmount?: amountSchema; date:
    pastTransactionDate; description?: string (≤ 200, '' → undefined) }`,
    refusing equal account ids ("Pick two different accounts").
  - `editTransferValidator`: all optional `amount`, `receivedAmount`,
    `date`, `description` (`''`/`null` → null).
  - `TransferJson` and `TransferSideJson` as the spec's API section;
    `toTransferJson(row)` and `transferInclude` in `src/lib/queries/transfers.ts`;
    `getTransfer(id, householdId): Promise<TransferJson | null>`.
  - In `src/lib/transfers/transfers.ts`, each taking `(db, …)` and running
    its own `db.$transaction`:
    `createTransfer(db, { householdId, userId, input }): Promise<TransferJson>`,
    `updateTransfer(db, { householdId, id, input }): Promise<TransferJson>`,
    `deleteTransfer(db, { householdId, id }): Promise<void>`. Errors are
    classes in the same file: `TransferNotFoundError` (404),
    `TransferInvalidError` (400, message), `TransferChangedError` (409).

- [ ] **Step 1: Validator tests**: same accounts → "Pick two different
      accounts"; amount 0 → the create validator's message; a valid body parses.
- [ ] **Step 2: Write tests** with a fake `tx` (`$queryRaw`,
      `transaction.create/update/delete`, `transfer.create/findFirst/delete`,
      `financialAccount.findMany`) and `lockAccountForBalanceWrite`,
      `recomputeAccountBalance` mocked from `@/lib/transactions/balance`
      (by export, as `accounts.checks.route.test.ts` does):
  - `createTransfer`: locks both accounts in id order (`['a1','b2']`
    whichever is from), **then** reads currencies (`findMany` call order
    after both locks); same currency without `receivedAmount` creates an
    EXPENSE of 100.00 on from and an INCOME of 100.00 on to, both
    `category: null`, same `date`, then `transfer.create` with
    `outId`/`inId` of those rows, then recomputes both; same currency with
    `receivedAmount` 99 → `TransferInvalidError`; different currencies
    without it → `TransferInvalidError("Type the amount received in PLN")`;
    with 430.12 → the INCOME side is 430.12; a lock that returns null →
    `TransferNotFoundError`, nothing created.
  - `updateTransfer`: reads the `Transfer` row unlocked, locks the side rows
    by id, **then** the `Transfer` row (`FOR UPDATE`), then the accounts by
    id (assert this call order: the sides before the `Transfer` row, or an
    account delete's SetNull cascade deadlocks with it); a locked `Transfer` row whose `outId`/`inId` differ from the ids read
    first (a side deleted meanwhile) → `TransferChangedError`, no update; a
    `Transfer` row gone under the lock (a concurrent delete won; the locked
    read returns `[]`) → `TransferNotFoundError`, no update; same currency: `amount` 50 updates both sides to 50.00;
    `date` updates both; a half transfer (`inId` null) updates only the
    out side and refuses `receivedAmount` (`TransferInvalidError`).
  - `deleteTransfer`: the same lock order and the same two refusals as
    `updateTransfer` (ids differ → `TransferChangedError`; row gone →
    `TransferNotFoundError`; nothing deleted in either); otherwise deletes
    the `Transfer` row **before** the sides (call order) and recomputes only
    accounts whose lock returned a row.
- [ ] **Step 3: Run; FAIL.**
- [ ] **Step 4: Implement.** Read `{ outId, inId }` with
      `tx.transfer.findFirst({ where: { id, householdId } })` (null →
      `TransferNotFoundError`); lock each non-null side id in sorted order with `SELECT "id","accountId"
FROM "Transaction" WHERE "id" = ${id} FOR UPDATE` (one statement per id,
      as `lockTransactionForWrite()` does; no array binding, which nothing here
      has tried with `$queryRaw`); then
      `SELECT "outId","inId" FROM "Transfer" WHERE "id" = ${id} FOR UPDATE` and
      compare. Amounts through `roundToCents()`.
- [ ] **Step 5: Run; PASS.** Update the `lockTransactionForWrite()` comment
      and `lockAccountForDelete()`'s: the account delete takes `Transfer` rows
      through its SetNull cascade after its entries, which is why transfer
      writes lock the sides before the `Transfer` row.
- [ ] **Step 6: Commit** `feat(transfers): create, edit and delete transfers`.

### Task 6: Transfer routes (Opus)

**Files:**

- Create: `src/app/api/transfers/route.ts` (POST)
- Create: `src/app/api/transfers/[id]/route.ts` (GET, PUT, DELETE)
- Test: `src/tests/api/transfers.route.test.ts`,
  `src/tests/api/transfers.id.route.test.ts`

**Interfaces:** Consumes Task 5. Responses: 401 without a session; 400 for
bad JSON (`{ error: 'Invalid JSON in request body' }`, as `PUT
/api/transactions/[id]`) or validation (`{ error: 'Invalid data', details:
z.flattenError(error) }`, the same route's shape); the error classes' statuses;
201 / 200 with `TransferJson`; 204 on delete; 500 logged with
`console.error`.

- [ ] **Step 1: Tests** (mock `@/lib/auth`, `@/lib/transfers/transfers` and
      `@/lib/queries/transfers`; `getTransfer` resolves `null` for the 404):
      401; 400 for `'{'`; 400 with `details` for same accounts; 201 passes
      `{ householdId, userId, input }`; `TransferNotFoundError` → 404;
      `TransferChangedError` → 409 `{ error: 'TransferChanged' }`; GET of
      another household → 404; DELETE → 204.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Commit** `feat(transfers): add the transfer routes`.

### Task 7: Refuse single sides elsewhere (Opus)

**Files:**

- Modify: `src/app/api/transactions/[id]/route.ts` (PUT, DELETE)
- Modify: `src/lib/shopping/trips.ts` (`finishTrip` attach)
- Modify: `src/app/api/accounts/[id]/route.ts` (DELETE)
- Test: `src/tests/api/transactions.id.route.test.ts`,
  `src/tests/lib/shopping/trips.test.ts`, `src/tests/api/accounts.id.route.test.ts`

- [ ] **Step 1: Tests:**
  - PUT and DELETE on a side: after `lockTransactionForWrite`, a
    `transfer.findFirst({ where: { OR: [{ outId: id }, { inId: id }] } })`
    returning `{ id: 't1' }` → 409 `{ error: 'TransferSide', transferId:
't1' }`, no update/delete/recompute (assert the check runs after the
    lock: call order).
  - `finishTrip` attaching a side → `ShoppingConflictError` "A transfer
    cannot pay for a trip", nothing created.
  - Account DELETE at zero: after the delete,
    `transfer.deleteMany({ where: { householdId, outId: null, inId: null } })`
    runs in the same `$transaction` (add `transfer.deleteMany` to the test's
    fake `prisma`).
- [ ] **Step 2–4:** fail, implement (checks beside `TRIP_EXPENSE`), pass.
- [ ] **Step 5: Commit** `feat(transfers): refuse editing one side alone`.

### Task 8: CSV, docs, real run

**Files:**

- Modify: `src/app/api/export/transactions/route.ts` (a `transfer` column)
- Modify: `CLAUDE.md` (Data: a Transfers paragraph; the smoke cleanup
  recipe; the code map lines for the new files)
- Test: `src/tests/api/export.route.test.ts`

- [ ] **Step 1: Test** `"marks transfer sides with the transfer id"`: a row
      with `transferOut: { id: 't1' }` has `t1` in the `transfer` column, a
      plain row an empty cell; the header lists `transfer` last.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Real run on `nonprod`** (`next start` after `yarn build`,
      a minted session cookie as CLAUDE.md describes): POST a transfer of 10
      from "Cash (seed)" to "Bank (seed)" → 201; both balances moved by 10;
      `/dashboard` and `/reports` figures unchanged; `PUT` and `DELETE /api/transactions/<side id>` → 409 `TransferSide`; PUT the transfer
      to 12 → both sides 12; DELETE the transfer → both balances back. Record
      the commands and outputs in `docs/progress/`.
- [ ] **Step 6: Full verify** (lint, format, type-check, test, then build),
      whole-branch review (`task-reviewer-capable`) and `security-reviewer`
      (new API routes).
- [ ] **Step 7: Commit** `feat(transfers): export transfer ids, document`.

## PR B — screens (branch `feat/transfers-ui`)

### Task 9: Recording a transfer

**Files:**

- Modify: `src/lib/transaction-entry.ts` (`EntryKind = TransactionType |
'TRANSFER'`, `transferAddedMessage(amount, currency, toName)` → "Moved
  €100.00 to Savings.", `receivedNeeded(from, to)`)
- Modify: `src/components/transactions/create-transaction-form.tsx` (third
  toggle button; From/To selects; "Received (PLN)" when currencies differ;
  no category)
- Modify: `src/app/transactions/new/page.tsx` and the
  `@newTransactionModal` page (`?type=TRANSFER&from=<id>`)
- Create: `src/hooks/useTransfers.ts` (`useCreateTransfer`,
  `useUpdateTransfer`, `useDeleteTransfer`; invalidate `transactionsKeys.lists()`
  and `accountsKeys.all`)
- Test: `src/tests/lib/transaction-entry.test.ts`

- [ ] **Step 1: Tests**: `transferAddedMessage(100, 'EUR', 'Savings')` →
      "Moved €100.00 to Savings."; `receivedNeeded` true for EUR→PLN, false
      for EUR→EUR; `categoryForKind(kind: EntryKind, last: LastEntry | null):
string` returns `''` for `'TRANSFER'` and the remembered category for
      `'EXPENSE'` (new, beside `categoryForType`, which keeps its signature).
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Commit** `feat(transfers): record a transfer from the form`.

### Task 10: Showing and editing a transfer

**Files:**

- Modify: `src/hooks/useTransactions.ts` (`TransactionsListResponse.data`
  items gain `transfer`, as Task 3's `TransactionListItem`)
- Modify: `src/components/transactions/entry-row.tsx` (the `entry` prop type
  gains `transfer`), `src/lib/spending.ts`
  (`entryTitle`/`entryDetail` for a side: "To Savings" / "From Bank" /
  "From a deleted account")
- Modify: `src/app/transactions/[id]/page.tsx` (a side: "Transfer", both
  accounts, Edit transfer / Delete transfer)
- Modify: `src/app/transactions/[id]/edit/page.tsx` and the
  `@editTransactionModal` edit page (redirect a side to
  `/transfers/<id>/edit`)
- Create: `src/app/transfers/[id]/edit/page.tsx`,
  `src/components/transfers/edit-transfer-form.tsx`,
  `src/components/transfers/delete-transfer-button.tsx`
- Modify: `src/app/accounts/[id]/page.tsx` ("Move money" link)
- Test: `src/tests/lib/spending.test.ts`

- [ ] **Step 1: Tests**: `entryTitle` for an out side with other name
      "Savings" → "To Savings"; in side → "From Bank"; other name null → "From
      a deleted account"; `entryDetail` for a side carrying a category (a hand-edited row) still
      leaves the category out.
- [ ] **Step 2–4:** fail, implement, pass.
- [ ] **Step 5: Real browser check** (Playwright against `next start`,
      light and dark, 390 px): record a transfer from the "+" form, see both
      sides on both account pages and the unfiltered Spending list, none on Home
      or the Expenses chip; edit it; delete it. Clean up what was added.
- [ ] **Step 6: Full verify, whole-branch review, commit**
      `feat(transfers): show and edit transfers`.

## Plan check

Round 1 (plan-checker, 2026-12-07 02:30): DEFECTS, all fixed above.

- **The serious one:** the first lock order (the `Transfer` row before its
  sides) deadlocks with an account delete's SetNull cascade. Tasks 5 and 6
  and the spec now lock the sides first.
- **The others:**
  - the route test mocks the transfer queries;
  - `getAccountTransactions`' include;
  - the client list type;
  - the existing exact assertions to update;
  - the right test file for `getCategoryTotals`;
  - exported validator parts;
  - the response shapes;
  - the trip refusal's body;
  - the guards named as guards;
  - `categoryForKind`;
  - the side relations renamed `outSide`/`inSide`, since `in` is risky as a Prisma field name.

Round 2 (plan-checker, 02:37): DEFECTS; the round 1 fixes hold, and the new
lock order was walked against every writer (account delete with its SetNull
cascade, two deletes of a transfer's two accounts, two edits, the plain entry
routes, the trip attach) with no cycle. Six text gaps, fixed above:

- a `Transfer` row gone under its lock is a 404;
- `deleteTransfer` refuses like `updateTransfer`;
- the pair reaches the week strip through `transactionListWhere()` and the
  day totals through a flag, appended last;
- the report-link guard is named;
- the lock order is stated in the Global Constraints;
- both lock comments are updated.

One per-id lock statement replaces an untried `ANY()` array binding.
**Self-approved overnight** after this round.

Round 3 (2026-12-07, morning, checking the round-2 fixes): READY. All six
gaps closed; three wording fixes folded in (the account delete named as
the one other lock order, both `balance.ts` comments in the file list, the
day totals' `AND[0]` assertions).
