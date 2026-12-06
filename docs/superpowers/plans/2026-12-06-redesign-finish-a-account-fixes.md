# Redesign finishing pass, PR A (account fixes) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix what misleads about accounts before the family trial: the "+-100%" trend, accounts in PLN and UAH, an account's currency surviving an edit (form and server), and React error 418 on the transaction pages.

**Architecture:** Rules are plain functions in `src/lib/` with Vitest tests (`percent.ts`, `account-currency.ts`, a zone argument on `formatDateTime()`); the server refuses a currency change on an account with entries inside the update's `db.$transaction`, after the account lock; the edit pages learn "has entries" from one query beside `getAccountsOverview()`. The hydration fix is decided by evidence gathered in Task 6, not by this plan.

**Tech Stack:** Next.js 15 App Router, React 19, Prisma 6 on Postgres, Vitest, yarn 1, Playwright (screenshots only).

**Spec:** `docs/superpowers/specs/2026-12-06-ui-redesign-finish-design.md`, section "PR A: account fixes", plus "Checks for every PR", "Constraints" and "Anti-goals".

**Branch:** `feat/redesign-finish-a`, cut with `git switch -c feat/redesign-finish-a --no-track origin/master` (master at `8ca882a` when written) in its own worktree under `.claude/worktrees/`; symlink `node_modules` (`ln -s ../../../node_modules node_modules`) and `.env`, then `yarn prisma generate`.

## Global Constraints

- Tokens only, never Tailwind palette colours; primary-coloured text is `text-link`; data colours are inline styles with `readableTextOn()`.
- Every rule a screen applies is a plain function in `src/lib/` with tests (Vitest cannot render components).
- Money leaves the server through `toJsonMoney()` / `moneyToNumber()`; totals in `Decimal`, per currency; days and months are the phone's zone (`getRequestTimeZone()`).
- New queries go in `src/lib/queries/` (risk path: security review), filtered by `session.user.householdId`.
- No schema change and no migration. One API contract change: `PUT /api/accounts/[id]` answers 409 to a currency change on an account with entries.
- Anti-goal: an account's currency never changes as a side effect of saving its other fields. Amounts in different currencies are never added; colour never carries meaning alone.
- `currencySymbols` stays as it is: PLN and UAH show their codes ("PLN 5,210.01").
- `src/app/api/accounts/[id]/route.ts` and `src/app/api/transactions/**` are capable-tier: implemented on opus in the main session (`implementer-capable` if delegated), reviewed by `task-reviewer-capable`.
- Tests never touch a database: route tests mock `@/lib/db` and `@/lib/auth` as `src/tests/api/accounts.id.route.test.ts` does (its `$transaction` calls the callback with a fake client).
- Commits: Conventional Commits, no AI attribution; stage paths by name, never `git add -A`.
- Verify, each its own run, sent together: `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test` (one file: `yarn test <path>`); then `yarn build` alone (never beside `yarn type-check`: TS6053). Report counts and exit codes.

## Review Focus

1. **A stale edit form saves after the partner logged the first entry.** Form opened with the currency unlocked, entry added elsewhere, then a currency change is saved: expect 409 and the toast, the account unchanged. Pinned in Task 3 (`answers 409 when the stored row has entries though the form thought none`) and Task 4 (creates take the account lock first, so the check cannot miss an uncommitted entry).
2. **An account whose currency is not on the list** (an imported one, or CHF): the edit form shows it, never a blank select, and saving a rename keeps it. Task 2 (`currencyOptions('CHF')`) and Task 5 (form uses it).
3. **A month with entries whose net is exactly zero, or a previous month with none:** no percentage at all, never "+100%" or "+-". Task 1 route tests.
4. **The browser in a different zone from the server, and a first visit with no `tz` cookie:** no error 418 on the three transaction pages, and dates shown in the phone's zone once the cookie is set. Task 6 tests and the Task 7 runs with `TZ=America/New_York` on the server and Berlin in the browser.
5. **A same-currency value sent with a rename on an account with entries** (the edit form always sends `currency`): 200, name changed. Task 3 (`accepts the stored currency with a rename`).

---

### Task 1: Signed trend percentage, none without last month

**Files:**

- Create: `src/lib/percent.ts`, `src/tests/lib/percent.test.ts`
- Modify: `src/lib/report.ts:36-47` (`categoryChange()` uses `signedPercent()`), `src/app/api/accounts/[id]/statistics/route.ts:64-96`, `src/hooks/useAccountStatistics.ts` (`trendPercentage: number | null`), `src/components/accounts/account-overview.tsx:93-117`
- Test: `src/tests/api/accounts.statistics.route.test.ts`, `src/tests/lib/report.test.ts` (must stay green unchanged)

**Interfaces:**

- Produces: `signedPercent(value: number, fractionDigits?: number): string` (default 1 digit; U+2212 minus, as `report.ts` already writes; no sign on a value that rounds to zero). Statistics response `trendPercentage: number | null`.

- [ ] **Step 1: Write the failing tests**

```ts
// src/tests/lib/percent.test.ts
it('signs a rise with a plus', () =>
  expect(signedPercent(12.34)).toBe('+12.3%'));
it('signs a fall with a true minus', () =>
  expect(signedPercent(-100)).toBe('−100.0%'));
it('puts no sign on zero or what rounds to it', () => {
  expect(signedPercent(0)).toBe('0.0%');
  expect(signedPercent(-0.04)).toBe('0.0%');
});
it('takes whole percents for the report', () =>
  expect(signedPercent(7, 0)).toBe('+7%'));
```

In `accounts.statistics.route.test.ts` (the previous-month `groupBy` mock now also returns `_count: { _all }`):

- `answers a null trend when last month had no entries` — previous groupBy `[]`, current net 50 → `trendPercentage` `null` (today: 100).
- `answers a null trend when last month netted to zero` — previous income 20, expense 20 → `null`.
- `answers a negative trend when the net fell` — previous net 100, current net 0 → `-100`.

- [ ] **Step 2: Run to see them fail:** `yarn test src/tests/lib/percent.test.ts` (module not found), `yarn test src/tests/api/accounts.statistics.route.test.ts` (100 ≠ null).

- [ ] **Step 3: Implement.** `signedPercent()` in `src/lib/percent.ts`; `categoryChange()` returns `signedPercent(percent, 0)` for its label (its own zero case stays). Route: add `_count: { _all: true }` to the previous-month `groupBy`; `trendPercentage` is `null` when that count is 0 or `prevNet` is 0, `trend` then `'stable'`. Component: no trend line when `trendPercentage === null`; label `${signedPercent(trendPercentage)} this month`; icon and colour (`text-income` / `text-destructive`) from the percentage's sign, not from `netChange` (a green icon beside "−100%" is the same lie).

- [ ] **Step 4: Run** `yarn test src/tests/lib/percent.test.ts src/tests/api/accounts.statistics.route.test.ts src/tests/lib/report.test.ts` — all pass.

- [ ] **Step 5: Commit** `fix(accounts): sign the trend from its number` (stage the files above by name).

### Task 2: PLN and UAH, and the currency rule

**Files:**

- Create: `src/lib/account-currency.ts`, `src/tests/lib/account-currency.test.ts`
- Modify: `src/constants/accounts.ts` (`supportedCurrencies` only), `src/components/accounts/add-account-form.tsx` (options from `currencyOptions()`)

**Interfaces:**

- Produces:

  - `type CurrencyOption = { code: string; label: string }`
  - `currencyOptions(current?: string): CurrencyOption[]` — `supportedCurrencies` in order; a `current` not on it is put first as `{ code: current, label: current }`.
  - `isCurrencyLocked(hasEntries: boolean): boolean`
  - `refusesCurrencyChange(stored: string, requested: string | undefined, hasEntries: boolean): boolean` — true only when `requested` is given, differs from `stored`, and `hasEntries`.

- [ ] **Step 1: Write the failing tests**

```ts
it('offers EUR, USD, PLN, UAH, GBP and JPY', () =>
  expect(currencyOptions().map((o) => o.code)).toEqual([
    'EUR',
    'USD',
    'PLN',
    'UAH',
    'GBP',
    'JPY',
  ]));
it('labels PLN and UAH with their signs', () =>
  expect(
    currencyOptions()
      .filter((o) => ['PLN', 'UAH'].includes(o.code))
      .map((o) => o.label)
  ).toEqual(['PLN (zł)', 'UAH (₴)']));
it('keeps a listed account currency once', () =>
  expect(currencyOptions('UAH').filter((o) => o.code === 'UAH')).toHaveLength(
    1
  ));
it('puts an unlisted account currency first', () =>
  expect(currencyOptions('CHF')[0]).toEqual({ code: 'CHF', label: 'CHF' }));
it('locks the currency once there is an entry', () => {
  expect(isCurrencyLocked(true)).toBe(true);
  expect(isCurrencyLocked(false)).toBe(false);
});
it('refuses only a different currency on an account with entries', () => {
  expect(refusesCurrencyChange('EUR', 'USD', true)).toBe(true);
  expect(refusesCurrencyChange('EUR', 'EUR', true)).toBe(false);
  expect(refusesCurrencyChange('EUR', undefined, true)).toBe(false);
  expect(refusesCurrencyChange('EUR', 'USD', false)).toBe(false);
});
it('leaves the shown symbols alone', () => {
  expect(formatMoney(5210.01, 'PLN')).toBe('PLN 5,210.01');
  expect(formatMoney(19014.7, 'UAH')).toBe('UAH 19,014.70');
});
```

- [ ] **Step 2: Run** `yarn test src/tests/lib/account-currency.test.ts` — fails (module not found).
- [ ] **Step 3: Implement.** Add `{ code: 'PLN', symbol: 'zł', label: 'PLN (zł)' }` and `{ code: 'UAH', symbol: '₴', label: 'UAH (₴)' }` after USD (order is my call, revisitable). `currencySymbols` untouched. The add form maps `currencyOptions()`.
- [ ] **Step 4: Run** the file again — passes; also `yarn test src/tests/lib/format-money.test.ts`.
- [ ] **Step 5: Commit** `feat(accounts): offer PLN and UAH`.

### Task 3: `PUT /api/accounts/[id]` refuses a currency change on an account with entries (capable tier)

**Files:**

- Modify: `src/app/api/accounts/[id]/route.ts` (PUT only)
- Test: `src/tests/api/accounts.id.route.test.ts` (the PUT tests live here, not in `accounts.route.test.ts`, which covers POST)

**Interfaces:**

- Consumes: `refusesCurrencyChange()` (Task 2), `lockAccountForBalanceWrite()`.
- Produces: 409 `{ error: "This account has entries, so its currency can't change" }` (`useUpdateAccount()` toasts `error` as is); 404 `{ error: 'Account not found' }` when the lock finds no row (today that path throws into the 500).

- [ ] **Step 1: Write the failing tests.** Extend the fake tx client to `{ financialAccount: { update, findUnique: txFindUnique }, transaction: { findFirst: txFindFirst } }`; `put(body)` helper as in the balance test.

  - `answers 409 to a currency change on an account with entries` — lock resolves, `txFindUnique` → `{ currency: 'EUR' }`, `txFindFirst` → `{ id: 't1' }`, body `{ currency: 'USD' }` → status 409, `error` as above, `update` not called.
  - `checks the entries after taking the account lock` — same setup: `lockAccountForBalanceWrite.mock.invocationCallOrder[0]` < `txFindFirst.mock.invocationCallOrder[0]`, and `txFindFirst` was called with `where: { accountId, account: { householdId: 'household-1' } }`.
  - `answers 409 when the stored row has entries though the form thought none` — outer `findUnique` → `{ id, currency: 'USD' }` (stale), `txFindUnique` → `{ currency: 'EUR' }`, entries present, body `{ currency: 'USD' }` → 409 (the check compares with the row read under the lock).
  - `accepts the stored currency with a rename` — entries present, body `{ name: 'Renamed', currency: 'EUR' }` → 200, `update` data `{ name: 'Renamed', currency: 'EUR' }`.
  - `changes the currency of an account with no entries` — `txFindFirst` → `null`, body `{ currency: 'USD' }` → 200, `update` data `currency: 'USD'`.
  - `takes the lock once for a balance and a currency` — body `{ balance: 5, currency: 'EUR' }` → `lockAccountForBalanceWrite` called once.
  - `answers 404 when the account is gone by the lock` — lock → `null`, body `{ currency: 'USD' }` → 404, `update` not called.
  - Existing `sets the opening balance …` test stays green.

- [ ] **Step 2: Run** `yarn test src/tests/api/accounts.id.route.test.ts` — the new ones fail (200 instead of 409, 500 instead of 404).

- [ ] **Step 3: Implement.** Inside the existing `db.$transaction`: when `balance !== undefined || currency !== undefined`, take `lockAccountForBalanceWrite()` once first (null → a dedicated not-found error mapped to 404 in the catch). When `currency !== undefined`: read the stored currency with `prisma.financialAccount.findUnique({ where: { id, householdId }, select: { currency: true } })` and whether any entry exists with `prisma.transaction.findFirst({ where: { accountId: id, account: { householdId } }, select: { id: true } })`; `refusesCurrencyChange(stored, currency, hasEntries)` → throw a dedicated error, mapped to the 409 before the existing message checks. Then the balance branch as today, then `update`. Errors as small classes (or one sentinel per case) checked with `instanceof`, not message text.

- [ ] **Step 4: Run** the file — all pass.
- [ ] **Step 5: Commit** `fix(api): keep an account's currency once it has entries`. Review: `task-reviewer-capable` (capable tier, a lock).

### Task 4: Creates take the account lock before inserting (capable tier)

Why this is in the plan: the spec says the check runs "after the account lock, so an entry added concurrently cannot slip between the count and the write". Against the code that does not hold yet. `lockAccountForBalanceWrite()` is `FOR NO KEY UPDATE`, which does not conflict with the `FOR KEY SHARE` an insert's foreign key takes, and `POST /api/transactions` and `finishTrip()` (log mode) insert first and lock only in `recomputeAccountBalance()`. An uncommitted insert is invisible to Task 3's `findFirst`, so the currency change commits and the entry lands under the new currency. Taking the same lock before the insert puts both writers on one lock. The order stays safe because a create holds no other row lock first. A `FOR UPDATE` on the currency path was rejected: it is the create-versus-lock deadlock that `balance.ts` already documents.

**Files:**

- Modify: `src/app/api/transactions/route.ts:77-94`, `src/lib/shopping/trips.ts:89-104` (log mode)
- Test: `src/tests/api/transactions.route.test.ts`, `src/tests/lib/shopping/trips.test.ts`

**Interfaces:**

- Consumes: `lockAccountForBalanceWrite(prisma, accountId, householdId)`; its `null` replaces the `financialAccount.findFirst` household check in both places (same 404 / `ShoppingNotFoundError('Account not found')`).

- [ ] **Step 1: Write the failing tests** (add `lockAccountForBalanceWrite` to each file's `@/lib/transactions/balance` mock):
  - transactions route: `locks the account before inserting the entry` — lock's `invocationCallOrder` < `transaction.create`'s, called with `(tx, accountId, 'household-1')`; update `checks the account against the household and records the author` and `answers 404 for an account of another household` to drive the lock (→ `null`) instead of `findFirst`.
  - trips: `locks the account before logging the expense` — same order assertion for `payment.mode === 'log'`; a lock → `null` still throws `ShoppingNotFoundError`.
- [ ] **Step 2: Run** `yarn test src/tests/api/transactions.route.test.ts src/tests/lib/shopping/trips.test.ts` — the order tests fail.
- [ ] **Step 3: Implement** in both places; `recomputeAccountBalance()` re-locks the same row in the same transaction, which is a no-op.
- [ ] **Step 4: Run** both files and `src/tests/api/shopping.trips.route.test.ts` — pass.
- [ ] **Step 5: Commit** `fix(api): lock the account before adding an entry`. Review: `task-reviewer-capable`.

### Task 5: The edit form keeps the currency

**Files:**

- Modify: `src/lib/queries/accounts.ts` (add `getAccountForEdit`), `src/app/accounts/[id]/edit/page.tsx`, `src/app/@editAccountModal/(.)accounts/[id]/edit/page.tsx`, `src/components/accounts/edit-account-form.tsx`
- Test: `src/tests/lib/queries/accounts.test.ts`

**Interfaces:**

- Consumes: `currencyOptions()`, `isCurrencyLocked()` (Task 2).
- Produces: `getAccountForEdit(id: string, householdId: string): Promise<{ account: FinancialAccountJson; hasEntries: boolean } | null>` — one `findUnique` with `include: { _count: { select: { Transaction: true } } }` (the relation is named `Transaction`), `_count` stripped before `toJsonMoney()`. `EditAccountForm` props become `{ initialAccount: FinancialAccountJson; hasEntries: boolean }`.

Decision: the server page passes `hasEntries`, read at render. That is enough for the form, because the server's check (Task 3) is what holds when the form is stale.

- [ ] **Step 1: Write the failing tests** (the file's own `@/lib/db` mock gains `financialAccount.findUnique`):
  - `reads the account for edit inside the household` — called with `where: { id, householdId: 'household-1' }`.
  - `says whether the account has entries` — `_count.Transaction: 3` → `hasEntries: true`; `0` → `false`.
  - `answers money as numbers and drops the count` — balance `Decimal('12.30')` → `12.3`, no `_count` key on `account`.
  - `answers null for an account outside the household` — `findUnique` → `null`.
- [ ] **Step 2: Run** `yarn test src/tests/lib/queries/accounts.test.ts` — fails (not exported).
- [ ] **Step 3: Implement** the query; both edit pages call it (null → `notFound()`) and pass `hasEntries`. Form: locked → the currency is fixed text in the field's place (code and label, plus a muted line "Fixed once the account has entries"), no select; unlocked → the select maps `currencyOptions(initialAccount.currency)`, so it is never blank. The payload still carries `currency` unchanged (the server accepts the same value). Tokens only.
- [ ] **Step 4: Run** the file — passes.
- [ ] **Step 5: Commit** `fix(accounts): show the currency fixed once there are entries`.

### Task 6: React error 418 on the transaction pages — cause first

Follow superpowers:systematic-debugging. No fix is written before Step 3's evidence names the text that differs.

**Files (expected, confirmed by Step 3):**

- Modify: `src/lib/date.ts` (`formatDateTime(date, timeZone?)`), `src/components/transactions/transaction-details.tsx`, `src/components/ui/date-time-picker.tsx`, the three server pages (and their modal twins) that pass the zone
- Test: `src/tests/lib/date.test.ts` (create if absent)

**Interfaces (if the evidence confirms the zone cause):**

- Produces: `formatDateTime(date: Date | string | number, timeZone?: string): string` — `'YYYY-MM-DD HH:mm'` in `timeZone` when given (`dayjs(date).tz(timeZone)`), else as today. Components that print a date take a `timeZone: string` prop from their server page's `getRequestTimeZone()`.

Suspects from reading, in order: (1) `transaction-details.tsx` prints `formatDateTime(transaction.date)` and `createdAt` in the server's zone on the server and the browser's on the client; (2) `DateTimePicker` prints its value with `formatDateTime()` on `/edit` and `/new`; (3) on `/new`, the form's default date is `new Date()` at render, so the server and the client differ when a minute boundary falls between them; (4) a `localStorage` read during render (the create form reads it in `useEffect`, so unlikely).

- [ ] **Step 1: Reproduce with the diff visible.** Dev mode prints the full hydration diff that the production build replaces with 418. Run `TZ=UTC yarn dev -p 3005` (pipe it through `awk '{ print strftime("%H:%M:%S"), $0; fflush() }'`), mint the cookie (`node <scratchpad>/mint.cjs <worktree>`, with `.env` loaded), and load `/transactions/<seed id>`, `/transactions/<seed id>/edit` and `/transactions/new` in Playwright with `timezoneId: 'Europe/Berlin'`, a `tz=Europe/Berlin` cookie and `page.on('console')` collecting `error` messages. Save the diff text ("+ client / - server") for each page.
- [ ] **Step 2: Confirm under `next start`.** `yarn build`, then `start.sh` with `export TZ=UTC` added. Run `shot.cjs` with Berlin: expect `pageerror` 418 on all three pages. Then run it with `timezoneId: 'UTC'`: if the error is gone, the zone is the cause. If it stays, suspect (3) or (4) and go back to Step 1's diff.
- [ ] **Step 3: Record the evidence** (the diff lines per page, both runs) in the task's report and in the findings doc of Task 8. The evidence picks the fix. A formatted date that differs → print it in the request's zone on both sides (Step 4). A time that differs by the render moment on `/new` → set the default date after mount, or make the server pass one `now` as a prop. Anything else → stop and report it before writing code.
- [ ] **Step 4: Write the failing test** (zone case):

```ts
it('prints the time in the given zone', () => {
  expect(formatDateTime('2026-12-06T23:30:00Z', 'Europe/Berlin')).toBe(
    '2026-12-07 00:30'
  );
  expect(formatDateTime('2026-12-06T23:30:00Z', 'UTC')).toBe(
    '2026-12-06 23:30'
  );
});
it('prints across a clock change in the zone', () =>
  expect(formatDateTime('2026-03-29T01:30:00Z', 'Europe/Berlin')).toBe(
    '2026-03-29 03:30'
  ));
```

Run `yarn test src/tests/lib/date.test.ts` — fails (the zone is ignored).

- [ ] **Step 5: Implement** where the difference starts: the server pages read `getRequestTimeZone()` and pass `timeZone` down; every date the three pages print goes through `formatDateTime(…, timeZone)`. A first visit with no cookie renders in UTC on both sides, then `TimeZoneSync` sets the cookie and re-renders in the phone's zone. The picker's own date arithmetic stays in the browser's zone, as today. Re-run the test — passes.
- [ ] **Step 6: Re-run Steps 1 and 2** — no hydration diff in dev, no `pageerror` under `next start` on the three pages with Berlin in the browser and UTC on the server. Also run with `America/New_York` on the server and Berlin in the browser (different offsets on both sides), and with the `tz` cookie removed.
- [ ] **Step 7: Commit** `fix(transactions): print dates in the phone's zone` (subject per the actual cause).

### Task 7: Real-app run and screenshots

Scripts: `/tmp/claude-1000/s/779248918258/scratchpad/start.sh`, `mint.cjs`, `shot.cjs`. They target port 3005 and the `review-redesign` worktree. **Adapt the `cd` path in `start.sh` and the argument to `mint.cjs` to this branch's worktree**, and add `export TZ=America/New_York` to `start.sh` so the server and the browser (Berlin) disagree. `.env` points at `nonprod`. Start from `yarn seed:nonprod` and delete only what you add.

- [ ] **Step 1:** `yarn build` (alone), then `start.sh` with a short await (background). `node mint.cjs <worktree>` with `.env` loaded.
- [ ] **Step 2: Currency run through the API** with the cookie. Create "Smoke EUR/PLN/UAH/USD" accounts (`POST /api/accounts`), rename each (`PUT { name, currency: <same> }`), and `GET` it: currency unchanged, 200s. Add one entry to "Smoke PLN", then `PUT { currency: 'EUR' }` → 409 with the message. Change "Smoke USD" (no entries) to EUR → 200. Clean up: delete the entry, `PUT { balance: 0 }`, delete each account (CLAUDE.md order).
- [ ] **Step 3: Screenshots** at 390×844, `node shot.cjs light <paths…>` and `node shot.cjs dark <paths…>`: `/accounts/new` (plus one shot with the currency select opened by a click, showing PLN and UAH), `/accounts/<seed id with entries>/edit` (fixed currency), `/accounts/<empty account>/edit` (select), `/accounts/<seed id>` (trend line or none), `/transactions/<seed id>`, `/transactions/<seed id>/edit`, `/transactions/new`. Expected: `errors: []` on every page, both schemes. Read each PNG; no "+-" anywhere.
- [ ] **Step 4:** `pkill -f next-server`. Nothing to commit (screenshots stay in the scratchpad; attach to the PR).

### Task 8: Checks, docs, branch reviews

- [ ] **Step 1: Verify**, each its own run, sent together: `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test`; then `yarn build` alone. Record test files/tests/failures and each exit code.
- [ ] **Step 2: Docs.** In `CLAUDE.md`'s code map: the 409 currency rule in `PUT /api/accounts/[id]` (Data), `account-currency.ts` and `getAccountForEdit()`, the lock-before-insert on both create paths (beside the lock order notes), `signedPercent()`, and how dates are zoned on the transaction pages. Add a dated findings record in `docs/progress/` with Task 6's evidence (the diff lines, which zone pairs reproduced it) and Task 7's API run (statuses). The plan's departure from the spec (Task 4) goes into the spec's PR A section as a dated note.
- [ ] **Step 3: Commit** `docs: record the account fixes`.
- [ ] **Step 4: Branch passes**, read-only, in parallel: `task-reviewer-capable` over `origin/master...HEAD` against the spec's PR A section and this plan; `security-reviewer` over the same range (an API contract change, a new query in `src/lib/queries/`, lock changes on two write paths). Fix the findings in the main session, then re-run the Step 1 checks.
- [ ] **Step 5:** Push and open the PR, with the screenshots and the counts. Vlad looks on his phone before merge.
