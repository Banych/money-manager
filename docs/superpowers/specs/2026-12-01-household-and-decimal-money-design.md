# Shared household and decimal money

Date: 2026-12-01. Issue 5 of `docs/family-plan.md` (#40); the build is issue 6
(#41). Status: draft, waiting for Vlad's approval.

Decided by Vlad on 2026-12-01: money becomes `Decimal(14,2)`, changed in place
(option A below); the household is a `Household` table whose members come
from an `ALLOWED_EMAILS` environment variable (option 2 below); and a small PR
makes the old code safe for `numeric` before the `prod` migration ("Rollout",
step 0). Choices marked
**(implementer's call)** were made while writing this and can be changed
without touching the data shape.

Decision records: `docs/decisions/2026-12-01-household-ownership.md` and
`docs/decisions/2026-12-01-decimal-money.md`.

## Why

The family trial needs Vlad and their partner to see and edit one set of
accounts and transactions (`docs/family-plan.md`, decisions of 2026-11-11).
Today every `FinancialAccount` and `Transaction` row is owned by one `userId`,
and every query filters on it, so the partner would start with an empty app.
Sign-in is open to any Google account with a verified email.

Money is `Float` (`double precision`). Balances are kept to the cent by
`roundToCents()` after every recompute, and a migration already had to round
stored balances (`20261110130000_round_account_balances_to_cents`: an account
shown as 0.00 held `5.55e-17` and could not be deleted). The trial's success
test compares the app's totals with the bank apps to the cent. The family plan
decided on 2026-11-11 to move to a decimal type in the same migration as the
household, so the production data is migrated once.

## Goals

1. Only emails listed in `ALLOWED_EMAILS` can sign in; any other Google account
   is refused. Taking an email off the list signs that person out on their
   next request.
2. Both partners see and edit the same accounts and transactions.
3. Each transaction records who logged it, and the app can show it.
4. `balance`, `openingBalance` and `amount` are stored as `DECIMAL(14,2)`.
5. The migration keeps every row and every amount to the cent, and the checks
   in "Checking the migration" prove it on `prod`.
6. While the migration has run on `prod` and the PR is not yet merged, the old
   code keeps working against the new schema (the rule in `CLAUDE.md`).

## Non-goals

- More than one household. The schema allows it; nothing creates a second one,
  and there is no UI to manage a household, invite anyone or leave.
- Roles or permissions inside the household. Both partners can do everything,
  including deleting accounts. The unused `Role` enum and `User.role` stay as
  they are.
- Dropping `FinancialAccount.userId` or making the new columns `NOT NULL`. That
  is a later PR, once no deployed code writes without them (see "Rollout",
  step 7).
- A per-person view, filters by author, or the success test's weekly count
  query. The count needs only `Transaction.userId`, which stays.
- Currency conversion, and anything in `docs/parking-lot.md` (the account-delete
  race and fixed categories included).
- Moving the allowlist into the database. Several households would need it;
  that is an additive change later.

## Anti-goals (a failure even if everything else works)

- An email that is not on the list gets in, or a removed one stays in.
- Any balance or amount changes value in the migration, by even a cent.
- The old code fails silently against the new schema while the migration waits
  for the merge, for example by writing accounts that the new code cannot see.
- An unset or empty `ALLOWED_EMAILS` lets everyone in. It must let no one in.

## Approaches considered

### Money type (Vlad chose A)

Common to both: amounts are stored exactly to the cent, and sums run in the
database.

- **A. `DECIMAL(14,2)`, changed in place.** One `ALTER COLUMN … TYPE`, same
  column names. Prisma returns `Prisma.Decimal` objects, so server code changes
  where it does arithmetic or hands rows to the client. Unknown: whether the
  old Prisma client, which declares these fields as `Float`, reads a `numeric`
  column. Checked in rollout step 2, before `prod`.
- **B. Integer cents in new columns** (`amountCents`, …). Exact JavaScript
  arithmetic, but two columns per value until a later drop, a trigger or a
  second backfill for rows the old code writes during the window, and every
  write site changes.

Chosen: A. One migration, and the client sees the same JSON numbers as today.

### Household and allowlist (Vlad chose 2)

Common to all three: accounts gain a `householdId`, `Transaction.userId` stays
and means "who logged it", the `signIn` callback refuses emails not on the list,
and existing rows move into one household created by the migration.

1. **`Household` table and an `AllowedEmail(email, householdId)` table.** Many
   households without a schema change, but adding a person is a write to `prod`
   from Vlad's terminal (an email cannot go into a migration file in git).
2. **`Household` table and `ALLOWED_EMAILS` in Vercel; every listed email joins
   the one household.** No database write to add someone; the list is a
   sensitive variable, not in git. A changed list reaches production only with a
   redeploy (the Ignored Build Step skips docs-only merges; `CLAUDE.md`,
   Config).
3. **No household: every allowed user sees every row.** Least code, but a
   release would need a second data-shape migration, and with no owner filter a
   sign-in bug exposes everything.

Chosen: 2. The expensive part, `Household` and the foreign keys to it, is the
same as in 1, and moving the list into a table later is additive.

## Data model

```prisma
model Household {
  id                String             @id @default(cuid())
  name              String
  createdAt         DateTime           @default(now())
  users             User[]
  financialAccounts FinancialAccount[]
}

model User {
  // … unchanged fields …
  householdId String?
  household   Household? @relation(fields: [householdId], references: [id])
}

model FinancialAccount {
  // … unchanged fields; userId stays and now means "created by" …
  householdId    String?    @default("<literal cuid>") // temporary, see below
  household      Household? @relation(fields: [householdId], references: [id])
  balance        Decimal    @default(0) @db.Decimal(14, 2)
  openingBalance Decimal    @default(0) @db.Decimal(14, 2)

  @@index([householdId])
}

model Transaction {
  // … unchanged fields; userId stays and means "logged by" …
  amount Decimal @db.Decimal(14, 2)
}
```

- Both `householdId` columns are nullable in this migration: the old code
  creates users (through the adapter) and accounts without one while the
  migration waits for the merge. `FinancialAccount.householdId` also gets a
  temporary column default, the household's literal id
  (`@default("<literal cuid>")`), so an account the old code creates in that
  window lands in the household instead of becoming invisible. Rollout step 7
  removes the default and sets `NOT NULL` in a later PR. A user the old code
  creates in the window joins at sign-in like any new user.
  `User.householdId` stays nullable: a user row exists only for allowed
  emails, and gets its household at first sign-in.
- `Transaction` gets no `householdId`; its household is its account's. Owner
  filters on transactions go through the account (`account: { householdId }`).
  The existing `@@index([accountId, date])` serves them.
- `Transaction.userId` keeps its foreign key and `onDelete: Cascade`, and its
  `@@index([userId, date])`, which the success test's weekly count per author
  uses.
- `DECIMAL(14,2)` holds up to 999,999,999,999.99. The transaction validator
  caps an amount at 1,000,000, but an account's `balance` has no cap
  (`src/lib/validators/account.validator.ts`), and a value past the column's
  range would fail the write with a 500. The account validators gain a cap of
  ±1,000,000,000, answered with a 400. **(implementer's call.)**
- No relation from `Household` to `Transaction`, and no `onDelete` on the new
  relations: nothing deletes a household.

## Migration (one Prisma migration, issue 6)

Generated with `prisma migrate dev --create-only` against `nonprod` (never
`prod`), then edited by hand to this shape. Every statement keeps the old code
working, except possibly the type change; see rollout step 2.

```sql
-- 1. The household and the new columns (nullable, additive).
CREATE TABLE "Household" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Household_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "User" ADD COLUMN "householdId" TEXT;
ALTER TABLE "FinancialAccount" ADD COLUMN "householdId" TEXT;
-- foreign keys and the FinancialAccount index as Prisma generates them

-- 2. One household; every existing user and account joins it, and accounts
--    created by the old code until the merge join it through the default.
INSERT INTO "Household" ("id", "name") VALUES ('<literal cuid>', 'Home');
UPDATE "User" SET "householdId" = '<literal cuid>';
UPDATE "FinancialAccount" SET "householdId" = '<literal cuid>';
ALTER TABLE "FinancialAccount"
  ALTER COLUMN "householdId" SET DEFAULT '<literal cuid>';

-- 3. Money to DECIMAL(14,2), rounded explicitly.
ALTER TABLE "FinancialAccount"
  ALTER COLUMN "balance" TYPE DECIMAL(14,2) USING ROUND("balance"::numeric, 2),
  ALTER COLUMN "openingBalance" TYPE DECIMAL(14,2) USING ROUND("openingBalance"::numeric, 2);
ALTER TABLE "Transaction"
  ALTER COLUMN "amount" TYPE DECIMAL(14,2) USING ROUND("amount"::numeric, 2);
```

- The household id is a literal written into the migration file (not a
  random function), so `nonprod` and `prod` get the same id and the file is
  reproducible. **(implementer's call)** The name `'Home'` appears nowhere in
  the UI yet.
- "Every existing user joins it" is right for `prod`, where the only user row
  is Vlad's (checked in rollout step 3 before the migration runs). On `nonprod`
  every test user joins the one household, which is what the shared test data
  wants anyway.
- `ROUND(x::numeric, 2)` is explicit even though the `numeric(14,2)` typmod
  would round on assignment: the intent is then readable, and the checks below
  compare against the same expression.
- The type change rewrites both tables under an `ACCESS EXCLUSIVE` lock. With
  the row counts the trial has, this takes well under a second.
- Old code against this schema: the `householdId` columns are invisible to it,
  and writes of a JavaScript number into a `numeric` column cast implicitly.
  Two reads are at risk:
  - The typed client reading `numeric` into fields it types as `Float`: may
    fail loudly. Unknown; rollout step 2 settles it.
  - `lockAccountForBalanceWrite` reads `openingBalance` through `$queryRaw`,
    which in Prisma 6 is expected to return a `numeric` column as a
    `Prisma.Decimal` (not yet checked). The old recompute then computes
    `roundToCents(account.openingBalance + net)`; `Decimal` + number
    concatenates strings, so 100 + 50 would store 10050. A silently wrong
    balance, written by every transaction create, edit or delete in the window.
    See "Rollout", step 0.

## Sign-in and sessions

- **`ALLOWED_EMAILS`**: a comma-separated list, compared after trimming and
  lowercasing both sides. Unset or empty means nobody is allowed (fail
  closed). Parsed by one helper, `isAllowedEmail(email)` in a new
  `src/lib/allowlist.ts`, read from `process.env` on each call so a test can
  set it. **(implementer's call: file and helper name.)** Set in Vercel for
  Production, Preview and Development as a sensitive variable, and in the local
  `.env`; listed in `README.md` with the other variables.
- **`signIn` callback**: keeps the `email_verified` check and also requires
  `isAllowedEmail(profile.email)`. A refusal sends the visitor to the sign-in
  page with NextAuth's `AccessDenied` error; the sign-in page shows "This
  Google account is not allowed to use this app." In next-auth 4 the callback
  runs before the adapter creates a user row, so a refused account leaves no
  row (to be confirmed in a test of the callback order, or on `nonprod`).
- **Joining the household**: in the `jwt` callback on first sign-in, when the
  user has no `householdId`, set it to the household. The household is the only
  row of `Household`; if there is not exactly one, the sign-in fails with a
  logged error, because this code cannot tell which one the person belongs to.
  The token then carries `householdId`.
- **Tokens from before the deploy** carry no `householdId`. The `jwt` callback
  fills it in with one database read of the user when it is missing (then it is
  in the token and the read does not repeat), so nobody has to sign in again.
  **(implementer's call, after the builder check: forcing a new sign-in would
  loop, see below.)**
- **Revocation** (Vlad's default, 2026-12-01: on the next request rather than
  at token expiry, which is 30 days). The check has to hold on both sides, or
  the pages loop: `AuthRedirect` (`src/components/auth-redirect.tsx`) and the
  sign-in page send an "authenticated" `useSession()` to `/dashboard`, whose
  server check then redirects back.
  - Server: `getAuthSession()` returns `null` unless the session has `user.id`,
    `user.householdId`, and an email `isAllowedEmail()` still accepts. An
    environment read per request, no database lookup.
  - Client: the `session` callback runs the same check and, when it fails,
    returns the session without `user`. The client components that decide on
    `status === 'authenticated'` decide on `session?.user` instead
    (`auth-redirect.tsx`, `src/app/auth/signin/page.tsx`,
    `src/components/navigation.tsx`). How next-auth 4.24 reports such a session
    to `useSession()` is to be confirmed in a test, not assumed.
  - A removed person still holds a cookie; it grants nothing. **(implementer's
    call.)**
- `types/next-auth.d.ts` gains `householdId: string` on `Session.user` and on
  `JWT`.

## Owner filters

Every query that filters on the signed-in user changes to the household:

- On `FinancialAccount`: `userId: session.user.id` → `householdId:
session.user.householdId`. Creating an account sets both `householdId` and
  `userId` (the creator; the column is still `NOT NULL`).
- On `Transaction`: `userId` → `account: { householdId }`. Creating a
  transaction keeps `userId: session.user.id`, the author. Editing or moving
  one does not change its author. **(implementer's call)**
- Moves between accounts stay limited to one currency (issue 4) and become
  "within the household"; a foreign account still answers 404.

The sites, from a search on 2026-12-01 (re-run it before building, the list
was not opened file by file):

- `src/lib/queries/transactions.ts` (lists, totals, balance totals)
- `src/lib/transactions/balance.ts` (net sum, latest date, balance update, both
  locks)
- `src/app/api/accounts/route.ts`, `src/app/api/accounts/[id]/route.ts`,
  `src/app/api/accounts/[id]/statistics/route.ts`,
  `src/app/api/accounts/[id]/transactions/route.ts`
- `src/app/api/transactions/route.ts`, `src/app/api/transactions/[id]/route.ts`,
  `src/app/api/transactions/totals/route.ts`
- `src/app/api/export/accounts/route.ts`,
  `src/app/api/export/transactions/route.ts`
- Server pages and modals: `src/app/accounts/[id]/page.tsx`,
  `src/app/accounts/[id]/edit/page.tsx`, `src/app/transactions/page.tsx`,
  `src/app/transactions/[id]/page.tsx`, `src/app/transactions/[id]/edit/page.tsx`,
  `src/app/@editAccountModal/(.)accounts/[id]/edit/page.tsx`,
  `src/app/@editTransactionModal/(.)transactions/[id]/edit/page.tsx`
- Widgets: `server-accounts-widget.tsx`, `server-expenses-income-widget.tsx`,
  and the `userId` prop of `recent-transactions-widget-block.tsx` and
  `useTransactions.ts`, which becomes unnecessary (the API scopes by session).

### The two row locks

The lock order stays: the transaction row first, then accounts sorted by id
(`CLAUDE.md`, Data). The SQL changes:

```sql
-- lockAccountForBalanceWrite(prisma, accountId, householdId)
SELECT "id", "openingBalance" FROM "FinancialAccount"
WHERE "id" = $1 AND "householdId" = $2
FOR NO KEY UPDATE;

-- lockTransactionForWrite(prisma, transactionId, householdId)
SELECT t."id", t."accountId" FROM "Transaction" t
JOIN "FinancialAccount" a ON a."id" = t."accountId"
WHERE t."id" = $1 AND a."householdId" = $2
FOR UPDATE OF t;
```

`OF t` is required. A plain `FOR UPDATE` on the join also locks the account
row, with `FOR UPDATE`, before the accounts are locked in id order: that breaks
the lock order, and `FOR UPDATE` on an account conflicts with the `FOR KEY
SHARE` a transaction insert takes, the deadlock `balance.ts` already documents.
A test asserts the SQL text contains `FOR UPDATE OF t`.

Two partners now write to the same accounts at the same time, which is the case
the locks exist for. Nothing new is needed; the locks were built for it, but
only mocked tests cover them, so issue 6's real-target check includes two
browsers editing one account at once.

## Money in code

- **Server arithmetic** uses `Prisma.Decimal`: `getAccountNetTransactions`
  returns a `Decimal` (`_sum.amount` is `Decimal | null`), the recompute is
  `openingBalance.plus(net)`, the delete check is `balance.isZero()`, totals in
  `src/lib/transactions/totals.ts` add with `.plus()`. `roundToCents` stays for
  incoming numbers.
- **Incoming numbers**: validators keep `z.number()`; the server rounds with
  `roundToCents` before writing, as account balances are today, and Prisma
  accepts a number for a `Decimal` field. The database would round anyway; the
  explicit round keeps the value the API returns equal to the stored one.
  **(implementer's call: round, not reject, an amount with more than 2
  decimals.)**
- **Outgoing values**: JSON stays numbers, so client components and hooks do
  not change. One helper, `moneyToNumber(value: Prisma.Decimal): number` in a
  new `src/lib/money.ts`, converts at every boundary:
  - API responses. `NextResponse.json` would otherwise serialise a `Decimal` as
    a string (`Decimal.toJSON`), and the client calls `toFixed` on it.
  - Server pages and modals passing rows to client components. Next refuses a
    `Decimal` instance as a prop ("Only plain objects can be passed to Client
    Components").
  - A converted value is a number with at most 2 decimals, so it is exact to
    the cent for display; no client arithmetic depends on more.
- **CSV export** writes money with `toFixed(2)`, so `12.3` becomes `12.30`.
  That changes the exported text, not its value. **(implementer's call.)**
- The statistics route's running balance (`accounts/[id]/statistics`) adds in
  `Decimal` and converts the series at the end.

## Showing the author

The transaction list item and the transaction details page show who logged an
entry: the user's `name`, else the part of their email before `@`. Queries that
feed them include `user: { select: { name: true, email: true } }`. The look is
issue 6's to settle; it adds no column.

## Rollout (issue 6)

0. **Make the old code safe for `numeric`** (decided by Vlad, 2026-12-01, over
   migrating and merging back to back): issue 6's first PR, small, to `master`,
   merged and deployed before the `prod` migration, that converts the `$queryRaw` result in
   `lockAccountForBalanceWrite` with `Number(...)`. Harmless on `Float`, and it
   turns the silent concatenation into correct arithmetic.
1. Build on a branch; tests and the real-target checks run against `nonprod`
   (`CLAUDE.md`, the two databases). Applying the migration there changes the
   schema under every other worktree and preview; say so first.
2. **Old code against the new schema, on `nonprod`.** With the migration
   applied, run `master`'s code (a worktree of `master`, `yarn dev`) against
   `nonprod`: list accounts, create an account and a transaction, edit and
   delete it, open the dashboard, and check that the account's balance after
   each step is the expected number (a wrong balance is the silent failure;
   an error page is the loud one). If it works, the deploy order below holds.
   If not, record it in a findings note and change step 5: the `prod`
   migration and the merge happen back to back, with the app unusable for
   those minutes. Vlad's call at that point.
3. **Before `prod`**: set `ALLOWED_EMAILS` in Vercel (Production, Preview,
   Development) with both partners' emails, and in the local `.env`. A missing
   variable locks everyone out once the new code deploys.
4. **Backup.** Whether Starter takes a backup on demand is still open
   (`docs/backups.md`). Otherwise either the newest backup is later than the
   last write, or Vlad takes a `pg_dump` with PostgreSQL 17 tools over the
   direct connection.
5. **Migrate `prod`** with Vlad's steps in `CLAUDE.md` (a connection string
   made for it, `migrate status` showing exactly this one pending migration,
   `migrate deploy`, the string deleted), with the checks below run before and
   after in the same subshell. The "before" run must show one `User` row: the
   old code has no allowlist, so any Google account that signed in since would
   otherwise join the household. Stop if it shows more.
6. **Merge**; Vercel deploys. Both partners open the app; their tokens get a
   `householdId` on the next request. The partner signs in for the first time
   and sees Vlad's accounts. A user row the old code creates after step 5 gets
   no household and is refused by the new code; it is deleted by hand later
   if it appears.
7. **Later PR**: drop the temporary default on
   `FinancialAccount.householdId`, check it has no nulls, then `SET NOT NULL`.
   Drop `FinancialAccount.userId` only once no code writes it.

**Removing someone later**: edit `ALLOWED_EMAILS` in Vercel, then redeploy
production with the Ignored Build Step cleared (a plain Redeploy of the same
commit is cancelled by that step; `CLAUDE.md`, Config). The person is signed
out on their next request after that deploy.

## Checking the migration

A read-only script, `scripts/check-money-migration.cjs`, alongside
`scripts/count-rows.cjs` **(implementer's call: name)**, printing:

1. Row counts of every table (as `count-rows.cjs` does).
2. Per account: `id`, `balance`, `openingBalance`, and the sum of income and of
   expense, each with `ROUND(x::numeric, 2)`. These SQL expressions give the
   same text before (on `double precision`) and after (on `numeric`), so the
   two outputs are compared with `diff`.
3. Accounts where `balance <> openingBalance + Σ income − Σ expense`. Expected
   none. If any appear before the migration, they are reported, not fixed: the
   migration does not recompute balances.
4. After the migration only: rows with a null `householdId` in `User` and
   `FinancialAccount` (expected none), and the number of households (expected
   one).

Run before and after on `nonprod` first, then on `prod` in step 5. Pass means
step 1's counts are equal, step 2's output is identical, and steps 3 and 4 show
what they expect. The output goes into the issue 6 progress log, without the
connection string.

## Tests (issue 6)

- `isAllowedEmail`: listed, other, case and spaces, unset, empty.
- `signIn` callback: refused when not listed, refused when unverified, allowed
  otherwise. `getAuthSession`: `null` when the email was removed or the token
  has no `householdId`.
- The `jwt` callback joins the one household; fails with none or two.
- Lock SQL: `householdId` in both, `FOR UPDATE OF t` in the transaction lock;
  the lock order test in `transactions.id.route.test.ts` still passes.
- Route tests: every route's `where` uses `householdId` (or
  `account.householdId`); a create sets `userId` to the author.
- Money: `moneyToNumber`, the recompute with `Decimal` values, the delete check
  on `Decimal(0)`, CSV `12.30`, a response body with numbers, not strings.

## What is left to the builder

- Splitting issue 6 into more than one PR (for example sign-in and allowlist
  first, then the household and money migration), if it passes the ship
  profile's ~8 steps or ~10 files; it likely does.
- The look of the author on the list and the details page, and the wording of
  the refusal on the sign-in page.
- Whether `src/lib/money.ts` also takes over `roundToCents`.
