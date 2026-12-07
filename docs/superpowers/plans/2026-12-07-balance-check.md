# Balance Check Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Either partner can confirm an account against the bank app by typing the bank's figure. Each check is kept, mismatches show with two fixes, and the Accounts list flags accounts that need a check.

**Architecture:** A new `AccountCheck` table (additive migration). Pure rules live in `src/lib/accounts/balance-check.ts`. Two balance helpers in `src/lib/transactions/balance.ts` (capable tier) are shared by the account edit and the new checks route. Reads and the write live in `src/lib/queries/account-checks.ts`. Routes: `POST`/`GET /api/accounts/[id]/checks`. UI: a check block on the account page, and a status on each Accounts row. The success test also prints each account's last check.

**Tech Stack:** Next.js 15 App Router, Prisma 6 on Postgres, React Query 5, Zod, Vitest.

**Status:** self-approved overnight (2026-12-07). The plan-checker and an Opus reviewer read it, and their findings are folded in: a pure helper keeps the edit route's tests unchanged, the balance and currency are read after the lock, the migration SQL is made offline, GET checks the household, no "latest match" read, the difference is worked out in Decimal, and the success test splits checks by household.

**Spec:** `docs/superpowers/specs/2026-12-07-balance-check-design.md`. Read it in full, along with the project `CLAUDE.md` (Data, Money, Auth and route protection, Shell and dashboard).

## Global Constraints

- The migration only adds: one table, its keys and index. No change to existing tables. Vlad runs it on `prod` with `scripts/migrate-prod.sh` before the merge.
- Capable tier, written and reviewed on opus: `src/lib/transactions/balance.ts`, `src/app/api/accounts/[id]/route.ts`. The edit route's existing tests (`src/tests/api/accounts.id.route.test.ts`) pass **unchanged**.
- The app's figure is the stored balance less the net of entries dated after the check's moment. It is always worked out on the server, in `Decimal`. The client sends only `bankBalance`.
- The balance fix runs in one `db.$transaction`: `lockAccountForBalanceWrite()` first, then the balance set, then the check insert. Its check always matches.
- Stale after **7 days** (`STALE_DAYS = 7`). Flagged when: the newest check is a mismatch, or the newest match is older than 7 days, or the account was never checked.
- Every route calls `getAuthSession()`, answers 401 itself, and filters by `session.user.householdId`. Another household's account id answers 404.
- Money: `Decimal` on the server; out through `toJsonMoney()`/`moneyToNumber()`; shown with `formatMoney()`; bank figures typed through `parseAmountInput()` with a leading minus allowed, rounded with `roundToCents()`, limited to ±`MAX_ACCOUNT_BALANCE`.
- Dates and "days ago" use the phone's zone (`getRequestTimeZone()`).
- Tokens only, never Tailwind palette colours. Flagged text is `text-rise`, and the words carry the meaning, not the colour. Targets are 44px on phones. Light and dark.
- Every screen rule is a plain function in `src/lib/` with a Vitest test. Tests never touch a database.
- No CSV export of checks. No editing or deleting a check.
- Commits: Conventional Commits, no AI attribution, files staged by name.

## Review Focus

1. **An entry dated after now** (an import's row, or an entry inside the validator's tolerance): the app's figure leaves it out, and the balance fix sets `balance` to the bank figure plus that entry's effect. → Task 2 `futureNet` tests, Task 4 route test "sets the balance with a future entry".
2. **Another household's account id** on `GET`, `POST` and the balance fix: 404, nothing written. → Task 4.
3. **A new entry landing during the balance fix:** the lock is taken before the net is read, so the fix and the entry run one after the other. → Task 4 test "takes the lock before reading the balance and the sums".
4. **The bank figure as typed on a phone:** "1.234,56" is refused (not read as 1.23456), "-45,10" for a credit card is accepted, "" is refused, and a figure past ±1,000,000,000 answers 400. → Task 3 `parseBankFigure` tests, Task 4 validator test.
5. **An account with checks in a currency it no longer has** (a currency change on an account with no entries): the status and history show each check in its stored `currency`. → Task 3 `checkStatus` test "formats in the check's currency".

---

## File map

- Create: `prisma/migrations/20261207120000_account_checks/migration.sql`, `scripts/migration-checks/20261207120000_account_checks.cjs`, `src/lib/accounts/balance-check.ts`, `src/lib/queries/account-checks.ts`, `src/lib/validators/account-check.validator.ts`, `src/app/api/accounts/[id]/checks/route.ts`, `src/components/accounts/balance-check.tsx`, `src/hooks/useAccountChecks.ts`.
- Modify: `prisma/schema.prisma`, `src/lib/transactions/balance.ts`, `src/app/api/accounts/[id]/route.ts`, `src/app/accounts/[id]/page.tsx`, `src/app/accounts/page.tsx`, `src/components/accounts/account-row.tsx`, `src/app/transactions/new/page.tsx`, `src/app/@newTransactionModal/(.)transactions/new/page.tsx`, `src/components/transactions/create-transaction-form.tsx`, `src/lib/trial/success-test.ts`, `CLAUDE.md`.
- Tests: `src/tests/lib/account-checks-migration.test.ts`, `src/tests/lib/transactions/balance.test.ts`, `src/tests/lib/accounts/balance-check.test.ts`, `src/tests/api/accounts.checks.route.test.ts`, `src/tests/lib/trial/success-test.test.ts`, `src/tests/lib/transaction-entry.test.ts`.

---

### Task 1: The table and its migration

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261207120000_account_checks/migration.sql`, `scripts/migration-checks/20261207120000_account_checks.cjs`. Test: `src/tests/lib/account-checks-migration.test.ts`.

**Interfaces:**

- Produces the model `AccountCheck { id String @id @default(cuid()); householdId String; accountId String; userId String; checkedAt DateTime @default(now()); bankBalance Decimal @db.Decimal(14,2); appBalance Decimal @db.Decimal(14,2); currency String }`.
  - Relations: `household`, `account` (onDelete Cascade), `user` (onDelete Cascade, as `Transaction.user`).
  - `@@index([accountId, checkedAt])`.
- Back relations: `Household.accountChecks`, `FinancialAccount.checks`, `User.accountChecks`.

- [ ] **Step 1: Write the failing test.** It reads the migration SQL, in the style of `src/tests/lib/shopping/migration.test.ts`, and expects:
  - `CREATE TABLE "AccountCheck"`.
  - The foreign key `AccountCheck_accountId_fkey` with `ON DELETE CASCADE`.
  - The index `AccountCheck_accountId_checkedAt_idx`.
  - It changes no existing table and drops nothing: `expect(sql).not.toMatch(/ALTER TABLE "(FinancialAccount|Transaction|User|Household)"/)` and `expect(sql).not.toMatch(/\bDROP\b|ALTER COLUMN|RENAME/i)`.
- [ ] **Step 2: Run it.** `yarn test src/tests/lib/account-checks-migration.test.ts` → FAIL (no file).
- [ ] **Step 3: Write the schema and the migration.**
  - Edit the schema.
  - Make the SQL offline, never from the shared database: `git show origin/master:prisma/schema.prisma > /tmp/claude-1000/s/322197572122/scratchpad/old.prisma`, then `yarn prisma migrate diff --from-schema-datamodel /tmp/claude-1000/s/322197572122/scratchpad/old.prisma --to-schema-datamodel prisma/schema.prisma --script`. The output may hold only the new table, its keys and its index. Never run `migrate dev`: it would drop the shopping and recipes expression indexes.
  - Then `yarn prisma generate`.
- [ ] **Step 4: Write the checks script,** in the style of `20261206120000_drop_purchase_line_list_item.cjs`. It is read-only and runs in one transaction.
  - "before": the table does not exist.
  - "after": the table exists with 0 rows, and its 3 foreign keys and the index are present (`information_schema` / `pg_indexes`).
- [ ] **Step 5: Run.** `yarn test src/tests/lib/account-checks-migration.test.ts` → PASS. `yarn type-check` → exit 0.
- [ ] **Step 6: Apply on `nonprod`.** Run `yarn prisma migrate deploy` from the worktree (`.env` is `nonprod`; say first that it changes the shared schema). Then `node --env-file=.env scripts/migration-checks/20261207120000_account_checks.cjs after` → exit 0.
- [ ] **Step 7: Commit** `feat(accounts): add the account check table`.

### Task 2: Shared balance helpers (capable tier)

**Files:** `src/lib/transactions/balance.ts`, `src/app/api/accounts/[id]/route.ts`. Test: `src/tests/lib/transactions/balance.test.ts` (existing file; add cases in its `vi.fn()` fake-client style).

**Interfaces:**

- Produces `openingBalanceFor(target: Prisma.Decimal, net: Prisma.Decimal): { balance: Prisma.Decimal; openingBalance: Prisma.Decimal }`. It is pure: `{ balance: target, openingBalance: target.minus(net) }`. A pure helper because `accounts.id.route.test.ts` mocks `getAccountNetTransactions` by module export. A helper inside `balance.ts` that called it would skip that mock and break the test.
- Produces `futureNet(prisma: PrismaClient | Prisma.TransactionClient, accountId: string, householdId: string, at: Date): Promise<Prisma.Decimal>`: income − expense of the account's entries with `date > at`, from one `transaction.groupBy({ by: ['type'], where: { accountId, account: { householdId }, date: { gt: at } }, _sum: { amount: true } })`. Zero with none.

- [ ] **Step 1: Failing tests.**
  - `openingBalanceFor(549.27, 25.10)` → `{ balance: 549.27, openingBalance: 524.17 }`, compared with `.equals`.
  - `futureNet`: a later income of 10 → 10; a later expense of 4.20 → −4.20; nothing later → 0.
  - The `where` holds `date: { gt: at }` and `account: { householdId }`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/transactions/balance.test.ts` → FAIL.
- [ ] **Step 3: Implement both.** In the edit route, replace the two lines that set `updateData.balance`/`openingBalance` with a spread of `openingBalanceFor(current, net)`. The route keeps calling `getAccountNetTransactions` itself, and the lock call and its order stay exactly as they are.
- [ ] **Step 4: Run** `yarn test src/tests/lib/transactions/balance.test.ts src/tests/api/accounts.id.route.test.ts` → PASS. `git diff --stat` must show `accounts.id.route.test.ts` untouched.
- [ ] **Step 5: Commit** `refactor(accounts): share the balance helpers`.

### Task 3: The check rules

**Files:** `src/lib/accounts/balance-check.ts`. Test: `src/tests/lib/accounts/balance-check.test.ts`.

**Interfaces (pure; numbers in cents-rounded JS numbers, display only):**

- `export const STALE_DAYS = 7`.
- `export interface CheckSummary { checkedAt: Date | string; bankBalance: number; appBalance: number; difference: number; currency: string; by: string }`. `difference` is bank − app, worked out on the server in `Decimal` (Task 4). 0 is a match.
- `checkStatus(latest: CheckSummary | null, now: Date, zone: string): { label: string; flagged: boolean }`:
  - `null` → "Not checked yet", flagged.
  - A match → "Matched today" / "Matched yesterday" / "Matched 2 days ago", using whole days in `zone`. More than `STALE_DAYS` days → "Not checked for 9 days", flagged.
  - A mismatch → "Off by €3.20 (3 Dec)", flagged. The money is `formatMoney(Math.abs(difference), currency)`, and the date is `entryWhen()` (`src/lib/home.ts`), which gives "today", "yesterday" or "3 Dec".
  - Only the newest check counts: a match before it changes nothing, so no "latest match" is read. This is the spec's flag rule, simplified.
- `missingEntryPrefill(c: Pick<CheckSummary, 'difference'>): { type: 'INCOME' | 'EXPENSE'; amount: number } | null`. `null` on a match. When the bank is higher, it is INCOME of the difference; when lower, EXPENSE of its absolute value.
- `parseBankFigure(text: string): number | undefined`: `parseAmountInput()` on the text without a leading `-` or `−`, negated when one was there. `undefined` when the text is empty or `parseAmountInput` returns `undefined` or `NaN`.

- [ ] **Step 1: Failing tests**, one `it` per label above, plus:
  - "a match 7 days ago is not flagged, 8 days is", in `Europe/Lisbon`, across midnight.
  - "formats in the check's currency": a PLN check prints `PLN 3.20`.
  - `missingEntryPrefill` in both directions, and `null`.
  - `parseBankFigure`: `"-45,10"` → −45.1, `"−45.10"` → −45.1, `"549.27"` → 549.27, `"0"` → 0, `""` → undefined, `"1.234,56"` → undefined.
- [ ] **Step 2: Run** `yarn test src/tests/lib/accounts/balance-check.test.ts` → FAIL.
- [ ] **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(accounts): add balance check rules`.

### Task 4: Queries, validator and routes

**Files:** `src/lib/queries/account-checks.ts`, `src/lib/validators/account-check.validator.ts`, `src/app/api/accounts/[id]/checks/route.ts`. Test: `src/tests/api/accounts.checks.route.test.ts`.

**Interfaces:**

- Validator: `accountCheckValidator = z.object({ bankBalance: accountBalance, setBalance: z.boolean().optional() })`. Export `accountBalance` from `account.validator.ts` rather than copy it.
  - My call: the balance fix may leave a CASH or PREPAID account negative. The edit route allows that today when no `type` is sent, and the bank's figure is the truth.
- `AccountCheckJson = CheckSummary & { id: string }`, with `checkedAt` as an ISO string. `by` is `authorName(user) ?? 'Someone'`, and `difference` is `moneyToNumber(bank.minus(app))`. Never subtract JS numbers.
- `recordAccountCheck(tx: Prisma.TransactionClient, input: { householdId; accountId; userId; bankBalance: Prisma.Decimal; setBalance: boolean; now: Date }): Promise<AccountCheckJson | null>`. It runs inside `db.$transaction` and returns `null` when the lock finds no row (another household's account, or gone). Steps, in this order:
  1. `lockAccountForBalanceWrite(tx, accountId, householdId)`.
  2. `tx.financialAccount.findUnique({ where: { id }, select: { balance, currency } })`, read after the lock, never before.
  3. `later = futureNet(tx, …, now)`.
  4. If `setBalance`: `target = bankBalance.plus(later)`, `net = getAccountNetTransactions(tx, …)`, update with `openingBalanceFor(target, net)`, and `appBalance = bankBalance`. Otherwise `appBalance = balance.minus(later)`.
  5. `tx.accountCheck.create(…)` with the account's `currency`, including `user: authorSelect`.
- `getAccountChecks(householdId, accountId, limit = 20): Promise<AccountCheckJson[] | null>`. `null` when `financialAccount.findFirst({ where: { id, householdId } })` finds nothing, so the route answers 404. Newest first.
- `getLatestChecks(householdId): Promise<Map<string, CheckSummary>>`: one `accountCheck.findMany({ where: { householdId }, distinct: ['accountId'], orderBy: [{ accountId: 'asc' }, { checkedAt: 'desc' }], include: { user: authorSelect } })`.
- Route `POST` → 201 with `AccountCheckJson`, or 404 on `null`. `GET` → 200 with `AccountCheckJson[]`, or 404 on `null`. Errors follow `src/app/api/accounts/[id]/route.ts`: 400 for malformed JSON and for validation, 500 logged with `console.error`.

**Test mocks:** `@/lib/auth`, and `@/lib/db` exposing `financialAccount.findFirst` and `accountCheck.findMany` on `db` itself (as `transactions.id.route.test.ts` does), with `$transaction` calling back a fake tx that has `financialAccount.{findUnique,update,findFirst}`, `transaction.groupBy` and `accountCheck.{create,findMany}`. In `@/lib/transactions/balance`, mock **only** `lockAccountForBalanceWrite` (through `importOriginal`), so `futureNet`, `getAccountNetTransactions` and `openingBalanceFor` really run. Feed `groupBy` one `mockResolvedValueOnce` per call, in order.

- [ ] **Step 1: Failing route tests:**
  - "answers 401 signed out" (GET and POST).
  - "answers 404 for another household's account": POST when the lock returns `null`, GET when `findFirst` returns `null`. Nothing is created.
  - "answers 400 to a figure past the limit, a missing figure and malformed JSON".
  - "records a match with the app figure worked out by the server": the body carries `appBalance: 1`, which is ignored.
  - "records a mismatch with its difference in Decimal": bank 549.27, stored 546.07 → `difference` 3.2.
  - "leaves out an entry dated later": stored 110 with a later income of 10, bank 100 → `appBalance` 100, a match.
  - "sets the balance with a future entry": stored 110, a later income of 10, a total net of 35.10, bank 549.27 → update `balance` 559.27 and `openingBalance` 524.17. The check has `appBalance` 549.27 and `difference` 0.
  - "takes the lock before reading the balance and the sums": the lock's `invocationCallOrder` is below `findUnique`'s and the first `groupBy`'s.
  - "GET lists newest first, capped at 20": asserts the `findMany` args.
- [ ] **Step 2: Run** `yarn test src/tests/api/accounts.checks.route.test.ts` → FAIL.
- [ ] **Step 3: Implement** the validator, queries and route.
- [ ] **Step 4: Run** → PASS. `yarn type-check` → exit 0.
- [ ] **Step 5: Commit** `feat(accounts): record balance checks`.

### Task 5: The account page

**Files:** `src/components/accounts/balance-check.tsx` (`'use client'`), `src/hooks/useAccountChecks.ts`, `src/app/accounts/[id]/page.tsx`, `src/app/transactions/new/page.tsx`, `src/app/@newTransactionModal/(.)transactions/new/page.tsx`, `src/components/transactions/create-transaction-form.tsx`. Test: `src/tests/lib/transaction-entry.test.ts` (new `parseAmountParam`).

**Interfaces:**

- Consumes `checkStatus`, `missingEntryPrefill` and `parseBankFigure` (Task 3), with the difference read from `AccountCheckJson.difference`, the routes (Task 4), and `getAccountChecks` for the server's first render.
- `useAccountChecks(accountId, initial)` and `useRecordCheck(accountId)`, with keys `accountChecksKeys` exported from the hook file. A success invalidates `accountsKeys.all` and the checks, and calls `router.refresh()`.
- `parseAmountParam(value: string | undefined): number | undefined` in `src/lib/transaction-entry.ts`: a positive number with at most 2 decimals, else undefined. Both new-entry pages add `amount?: string` to their `searchParams` type and pass `defaultAmount` to `TransactionForm`, which seeds `amountText` and the form's `amount`.

- [ ] **Step 1: Failing test** for `parseAmountParam`: `"3.2"` → 3.2, `"3.205"` → undefined, `"-1"` → undefined, `undefined` → undefined.
- [ ] **Step 2: Run** → FAIL, **Step 3:** implement, **Step 4:** run → PASS.
- [ ] **Step 5: Build the block** under the summary, using the spec's sketch and copy:
  - The status line.
  - **Matches bank?**, which opens the figure field (`inputMode="decimal"`, empty, `h-11`) and **Save**.
  - The result in place:
    - On a mismatch, **Add the missing entry** links to `/transactions/new?accountId=…&type=…&amount=…`.
    - **Set the balance to {figure}** opens an `AlertDialog` with the spec's sentence, then posts `{ bankBalance, setBalance: true }`.
  - "Recent checks" lists date, who, both figures and the difference.
- [ ] **Step 6: Verify** `yarn type-check` and `yarn lint` → exit 0.
- [ ] **Step 7: Commit** `feat(accounts): check an account against the bank`.

### Task 6: The Accounts list status

**Files:** `src/app/accounts/page.tsx`, `src/components/accounts/account-row.tsx`.

**Interfaces:** consumes `getLatestChecks` (Task 4) and `checkStatus(latest ?? null, now, zone)` (Task 3). `AccountRow` gains `check: { label: string; flagged: boolean }`. The second line reads `{lastEntry} · {check.label}`, with the label in `text-rise` when flagged.

- [ ] **Step 1: Wire it.** The page runs `getLatestChecks(householdId)` beside its other reads (one more `Promise.all` member).
- [ ] **Step 2: Verify** `yarn type-check`, `yarn lint` → exit 0.
- [ ] **Step 3: Commit** `feat(accounts): show each account's bank check`.

### Task 7: The success test prints the last check

**Files:** `src/lib/trial/success-test.ts`. Test: `src/tests/lib/trial/success-test.test.ts`.

**Interfaces:**

- `HouseholdFigures` gains `checks: { accountId: string; checkedAt: Date; bankBalance: Prisma.Decimal; appBalance: Prisma.Decimal; by: string }[]`, the newest per account.
- `readSuccessTest` adds one read: `accountCheck.findMany({ distinct: ['accountId'], orderBy: [{ accountId: 'asc' }, { checkedAt: 'desc' }], select: {…, householdId, userId, user: authorSelect} })`.
  - Checks are split per household like the accounts, and `by` is `authorName(user) ?? user id`.
  - It stays read-only, inside the script's transaction.
- The numbers table gains a `last bank check` column: `2026-12-09 Vlad bank 549.27 app 549.27 ok`, `… OFF BY 3.20`, or `never`. The date is in the script's `--tz`.

- [ ] **Step 1: Failing tests:**
  - `formatSuccessTest` prints each of the three cases.
  - In the existing tests, `fakeDb()` gains `accountCheck: { findMany }` and every fixture gains `checks: []`.
  - The household-split test gets an `h2` check and asserts that `h1.checks` leaves it out.
- [ ] **Step 2: Run** `yarn test src/tests/lib/trial/success-test.test.ts` → FAIL. **Step 3:** implement. **Step 4:** run → PASS.
- [ ] **Step 5: Dry run on `nonprod`:** `node --env-file=.env scripts/success-test.cjs --start 2026-12-06 --tz Europe/Lisbon` → exit 0 with the new column.
- [ ] **Step 6: Commit** `feat(trial): print each account's last bank check`.

### Task 8: Checks, real app, docs

- [ ] **Step 1:** `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test` as separate parallel runs, each with its exit code and the test counts. Then `yarn build` on its own.
- [ ] **Step 2: Real app.** `next start` on port 3005 with a minted cookie, on `nonprod`, at 390×844, light and dark, with the browser in a different zone from the server. Steps:
  1. Add a smoke entry on "Cash (seed)".
  2. Check with a wrong figure → "off by", then **Add the missing entry** (the form opens prefilled).
  3. Check again → match.
  4. Check wrong again → **Set the balance** → match, and the balance shows the bank's figure.
  5. Look at `/accounts` for the statuses and a flagged row.
  6. Clean up. Delete the smoke entry through the API. Delete the checks rows by id with a `node --env-file=.env` script on `nonprod` that refuses any other database, using the seed guard's fingerprint. Then `yarn seed:nonprod`, which resets "Cash (seed)" and its opening balance.
- [ ] **Step 3: `CLAUDE.md`:** the Data map (the table, the helpers, the routes), the Accounts list and account page lines, and the success test's new column.
- [ ] **Step 4: Reviews.**
  - A whole-branch `task-reviewer-capable` review.
  - A `security-reviewer` pass (new routes, query, schema).
  - Record HEAD and status around each.
  - Then the PR draft for Vlad, with the `prod` migration step named. Stop.
