# Redesign finish, PR B: detail pages and money polish — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the account page and the transaction page in the redesign's frame, delete the old components behind them, and finish the money polish (true minus sign, non-wrapping Home tiles, two-line account names, a flat add-account page).

**Architecture:** Both detail pages become server pages over queries in `src/lib/queries/`, rendered in the phone's zone and refreshed by `RefreshOnChange`. The account page's entry list is the one client part: it reuses the Spending list's pieces (`useInfiniteAllTransactions`, `groupByDay`, `EntryRow`) through a new `accountId` filter on the household list, so each day header keeps the server's whole-day total and "Show more" reaches every entry. Every rule is a plain function in `src/lib/` with a Vitest test.

**Tech Stack:** Next.js 15 App Router, React Query, Prisma 6 (`Prisma.Decimal`), Tailwind tokens, Vitest, yarn 1.

**Spec:** `docs/superpowers/specs/2026-12-06-ui-redesign-finish-design.md`, section "PR B: detail pages and money polish", plus "Checks for every PR", "Constraints" and "Anti-goals". Read it with this plan.

## Global Constraints

- Tokens only, never Tailwind palette colours; primary-coloured text is `text-link`; data colours are inline styles with `readableTextOn()`.
- Every rule a screen applies is a plain function in `src/lib/` with tests (Vitest cannot render components).
- Money leaves the server through `toJsonMoney()` / `moneyToNumber()`; totals are computed in `Decimal`, per currency; days and months are the phone's zone (`getRequestTimeZone()`).
- New queries go in `src/lib/queries/` (a risk path: a security review), filtered by `session.user.householdId`.
- No schema change and no migration.
- Anti-goals: logging gets no slower; colour never carries meaning alone; amounts in different currencies are never added; text on a data colour passes WCAG AA; an account's currency never changes as a side effect of saving its other fields.
- Negative amounts show U+2212 (`−`), never a hyphen; CSV output is unchanged (it does not use `formatMoney()`).
- The account page shows no percentage and none of the old stat boxes.
- `/api/accounts/[id]/statistics` and its test stay (parked, non-goal); only the client hook goes.
- Project rules (CLAUDE.md): tests never touch a database (`vi.mock('@/lib/db', …)` as in `src/tests/lib/queries/accounts.test.ts`); stage paths by name, never `git add -A`; Conventional Commits, no AI attribution; run Prettier on touched files only (`yarn prettier --write <files>`); never run `yarn build` and `yarn type-check` at the same time in one checkout.

## Review Focus

1. **An account with more entries than one page** (the imported Revolut account has 200+): "Show more" keeps loading to the end, and a day split across two pages shows its whole total once. Pinned by `mergeDayTotals` tests (Task 4) and the key test (Task 3).
2. **The account page's list sharing a cache with Spending**: without `accountId` in the query key, the account page would show the household's entries (or Spending the account's). Pinned by the `transactionsKeys` test in Task 3.
3. **Another household's or a deleted id**: `/accounts/<foreign id>` is a not-found page, `/api/transactions?accountId=<foreign id>` an empty list, never their rows. Pinned by the `where` tests in Tasks 3 and 5.
4. **The phone's zone differs from the server's**: an entry at 23:30 UTC shows on the next day and time in Berlin on the transaction page and in the account's day groups; "this month" ends at the zone's month end. Pinned by `transactionWhen` tests (Task 7) and the zone passed to every read (Task 6).
5. **After an edit or delete from a detail page**: editing in the modal and going back shows the new values; deleting lands on the previous page; deleting an account with a non-zero balance shows "Balance must be zero before deletion." Pinned by `refreshOnArrival` tests (Tasks 6, 7) and checked by hand in Task 9.

---

## Setup (before Task 1)

Branch from `origin/master` in its own worktree (another session uses `review-redesign`):

```bash
cd /home/dev/repos/money-manager
git fetch origin
git worktree add .claude/worktrees/ui-detail-pages -b feat/ui-detail-pages --no-track origin/master
cd .claude/worktrees/ui-detail-pages
ln -s ../../../node_modules node_modules
ln -s ../../../.env .env
yarn prisma generate
```

If PR A (account fixes) has merged, `origin/master` holds it. If PR A merges while this branch is open, merge `master` in: PR A edits `account-overview.tsx`, which Task 6 deletes; resolve by keeping the deletion, then delete PR A's signed-percentage helper and its tests if `account-overview.tsx` was their only caller (`rg` for its name first).

### Task 1: The true minus sign

**Files:**

- Modify: `src/lib/format-money.ts`
- Modify: `src/lib/spending.ts` (`dayTotalLine`)
- Modify: `src/components/transactions/entry-row.tsx`
- Test: `src/tests/lib/format-money.test.ts`, `src/tests/lib/spending.test.ts`

**Interfaces:**

- Produces: `export const MINUS = '−'` (U+2212, typed literally with a comment naming the code point); `formatMoney(amount: number, currency: string): string` (signature unchanged, negative now `MINUS`); `formatSignedMoney(amount: number, currency: string, direction: 'in' | 'out'): string` — the magnitude of `amount` with `+` for `in`, `MINUS` for `out`, and no sign when it rounds to `0.00`.

- [ ] **Step 1: Write the failing tests**

```ts
// format-money.test.ts — replace 'puts the minus before the symbol'
it('puts a true minus (U+2212) before the symbol', () => {
  expect(formatMoney(-3, 'GBP')).toBe('−£3.00');
  expect(formatMoney(-1234.5, 'EUR')).not.toContain('-');
});
describe('formatSignedMoney', () => {
  it('signs money in with a plus and money out with a true minus', () => {
    expect(formatSignedMoney(2400, 'EUR', 'in')).toBe('+€2,400.00');
    expect(formatSignedMoney(61.2, 'EUR', 'out')).toBe('−€61.20');
    expect(formatSignedMoney(120, 'UAH', 'out')).toBe('−UAH 120.00');
  });
  it('signs the magnitude, whatever sign the number carries', () => {
    expect(formatSignedMoney(-5, 'EUR', 'out')).toBe('−€5.00');
  });
  it('shows no sign on an amount that rounds to zero', () => {
    expect(formatSignedMoney(0, 'EUR', 'out')).toBe('€0.00');
    expect(formatSignedMoney(0.004, 'EUR', 'in')).toBe('€0.00');
  });
});
// spending.test.ts — the two hyphen assertions become
).toBe('−€61.20 · +€2,400.00 · −UAH 120.00');
expect(groups[1].total).toBe('−€9.00');
```

(The `−` escapes are fine in test files; the source constant is typed literally.)

- [ ] **Step 2:** Run `yarn test src/tests/lib/format-money.test.ts src/tests/lib/spending.test.ts` — expect FAIL (hyphen, and `formatSignedMoney` not exported).
- [ ] **Step 3: Implement** `MINUS` and `formatSignedMoney` in `format-money.ts`; `formatMoney` uses `MINUS`. `dayTotalLine` uses `formatSignedMoney(t.expenses, t.currency, 'out')` / `(t.income, t.currency, 'in')`. `EntryRow` replaces `{income ? '+' : '-'}{formatMoney(…)}` with `formatSignedMoney(entry.amount, entry.account.currency, income ? 'in' : 'out')`. Update the `formatMoney` doc comment's example to `"−$3.00"`.
- [ ] **Step 4:** Run the same tests — PASS. Then search `src` (not `src/generated`) for a `'-'` or a `-${formatMoney(` glued before money: only `transaction-list-item.tsx` and `transaction-details.tsx` remain (deleted in Tasks 6–7). `yarn test src/tests/lib/csv.test.ts` still passes unchanged.
- [ ] **Step 5: Commit** `fix(money): show a true minus sign on negative amounts` (stage the five files by name).

### Task 2: Money screens polish (Home tiles, account names, add-account page)

**Files:**

- Modify: `src/lib/home.ts`, `src/components/home/currency-tiles.tsx`
- Modify: `src/components/accounts/account-row.tsx`
- Modify: `src/app/accounts/new/page.tsx`, `src/components/accounts/add-account-form.tsx` (button row only)
- Test: `src/tests/lib/home.test.ts`

**Interfaces:**

- Produces: `currencyTileAmountClass(formatted: string): 'text-2xl' | 'text-xl' | 'text-lg'` in `src/lib/home.ts` — by the formatted string's length: up to 10 characters `text-2xl`, up to 13 `text-xl`, longer `text-lg` (starting values for the 390px tile; adjust in Task 9 if a screenshot still wraps, and update the test with them).

- [ ] **Step 1: Write the failing test**

```ts
describe('currencyTileAmountClass', () => {
  it('keeps the large figure for a short amount', () => {
    expect(currencyTileAmountClass('€1,234.50')).toBe('text-2xl');
    expect(currencyTileAmountClass('€19,014.70')).toBe('text-2xl');
  });
  it('steps down for a long one instead of wrapping', () => {
    expect(currencyTileAmountClass('UAH 19,014.70')).toBe('text-xl');
    expect(currencyTileAmountClass('UAH 190,014.70')).toBe('text-lg');
    expect(currencyTileAmountClass('−UAH 19,014.70')).toBe('text-lg');
  });
});
```

- [ ] **Step 2:** `yarn test src/tests/lib/home.test.ts` — FAIL (not exported).
- [ ] **Step 3: Implement** the function. `CurrencyTiles`: format once, put `currencyTileAmountClass(text)` and `whitespace-nowrap` on the amount span in place of `text-2xl`. `AccountRow`: the name span drops `truncate` for `line-clamp-2 break-words` (two lines, then an ellipsis). `/accounts/new`: the same frame as `/accounts/[id]/edit` (`container mx-auto max-w-2xl px-4 py-8`, `BackButton` beside an `h1` "Add account" and the muted line "Create a new account to track your finances."), no `Card`. `AddAccountForm`'s button row becomes the edit form's: `flex gap-3 pt-4`, Cancel and Create each `flex-1` (it also shows in the add-account modal; that is intended).
- [ ] **Step 4:** `yarn test src/tests/lib/home.test.ts` — PASS; `yarn type-check` exits 0.
- [ ] **Step 5: Commit** `feat(ui): keep long amounts and names readable` (stage by name).

### Task 3: Filter the household list by account

**Files:**

- Modify: `src/lib/queries/transactions.ts` (`transactionListWhere`, `getAllTransactions` param type)
- Modify: `src/lib/validators/transaction.query.validator.ts`
- Modify: `src/hooks/useTransactions.ts` (`UseTransactionsOptions`, `fetchAllTransactions`, `useInfiniteAllTransactions`)
- Test: `src/tests/lib/queries/transactions.days.test.ts`, `src/tests/lib/validators/transaction.query.validator.test.ts`, `src/tests/api/transactions.route.test.ts`, `src/tests/hooks/transactions-keys.test.ts`

**Interfaces:**

- Produces: `transactionListWhere(params: Omit<TransactionListParams, 'page' | 'limit'>)` — with `accountId` it adds a top-level `accountId`, keeping `account: { householdId, … }`; `getAllTransactions(params: TransactionListParams & { timeZone?: string })`; `transactionQuerySchema` gains `accountId: z.string().min(1).max(64).optional()` (so `GET /api/transactions?accountId=` filters, the route passes `...parsed.data` already; the week schema inherits it harmlessly); `UseTransactionsOptions.accountId?: string`, sent by `fetchAllTransactions` and part of `useInfiniteAllTransactions`'s `globalList` key.
- Do not change `filtersFromParams`/`FILTER_KEYS` in `spending.ts`: the account is not a Spending filter.

- [ ] **Step 1: Write the failing tests**

```ts
// transactions.days.test.ts
it('narrows to one account and keeps the household check', () => {
  expect(transactionListWhere({ householdId: 'h1', accountId: 'a1' })).toEqual({
    accountId: 'a1',
    account: { householdId: 'h1' },
  });
});
it("reads one account's page and its day totals under the same where", async () => {
  findMany.mockResolvedValueOnce([listed('t1', '2026-12-05T09:00:00Z')]).mockResolvedValueOnce([]);
  await getAllTransactions({ householdId: 'h1', accountId: 'a1', timeZone: 'Europe/Berlin' });
  expect(findMany.mock.calls[0][0].where).toEqual({ accountId: 'a1', account: { householdId: 'h1' } });
  expect(count.mock.calls[0][0].where).toEqual({ accountId: 'a1', account: { householdId: 'h1' } });
  expect(findMany.mock.calls[1][0].where.AND[0]).toEqual({ accountId: 'a1', account: { householdId: 'h1' } });
});
// transaction.query.validator.test.ts
it('takes an account id and refuses an empty one', () => {
  expect(transactionQuerySchema.parse({ accountId: 'a1' }).accountId).toBe('a1');
  expect(transactionQuerySchema.safeParse({ accountId: '' }).success).toBe(false);
});
// transactions.route.test.ts, in 'GET /api/transactions', in the file's own style
it("passes accountId on with the session's household", …)  // getAllTransactions/db called with accountId 'a1' and householdId from the session, not the query
// transactions-keys.test.ts — export the key builder the hook uses
it('keeps an account list apart from the household list', () => {
  expect(infiniteListKey({ limit: 20, accountId: 'a1' })).not.toEqual(infiniteListKey({ limit: 20 }));
  expect(infiniteListKey({ limit: 20, accountId: 'a1' }).slice(0, 2)).toEqual([...transactionsKeys.lists()]);
});
```

- [ ] **Step 2:** Run the four files — FAIL.
- [ ] **Step 3: Implement.** Extract `export function infiniteListKey(filters: Omit<UseTransactionsOptions, 'page' | 'enabled'> & { limit: number })` from the inline `globalList({ infinite: true, … })` in `useInfiniteAllTransactions` (add `accountId`) and use it there. Update the `TransactionListParams.currency` doc comment if it names `getAccountTransactions` as the account path.
- [ ] **Step 4:** Run the four files — PASS; `yarn test src/tests/lib/spending.test.ts src/tests/api/transactions.week.route.test.ts` still pass.
- [ ] **Step 5: Commit** `feat(api): filter the transaction list by account`.

### Task 4: Shared list pieces (day totals, titles, back link)

**Files:**

- Modify: `src/lib/spending.ts`, `src/components/spending/spending-page-client.tsx`, `src/components/transactions/entry-row.tsx`
- Create: `src/components/back-link.tsx`
- Test: `src/tests/lib/spending.test.ts`

**Interfaces:**

- Produces (in `src/lib/spending.ts`): `mergeDayTotals(pages: { days?: DayTotal[] }[]): DayTotal[]` (the `useMemo` body of `spending-page-client.tsx` moved out: one entry per day and currency, a later page's answer replacing an earlier one); `entryTitle(entry: { description: string | null; category: string | null }): string` (`description || category || 'No description'`, as `EntryRow` does inline today); `entryDetail(entry, options?: { account?: boolean })` — `account: false` leaves the account name out (default `true`, existing callers unchanged).
- Produces: `BackLink({ label, href }: { label: string; href?: string })` — `'use client'`; with `href` a `next/link`, without it a button calling `router.back()`; an `ArrowLeft` icon, `text-link`, `min-h-11`, no `aria-label` override (the old `BackButton` says "Close modal").

- [ ] **Step 1: Write the failing tests**

```ts
describe('mergeDayTotals', () => {
  it('counts a day that two pages both carry once', () => {
    const day = { day: '2026-12-05', currency: 'EUR', expenses: 9, income: 0 };
    expect(mergeDayTotals([{ days: [day] }, { days: [day] }])).toEqual([day]);
  });
  it('keeps each currency of a day and tolerates a page without days', () => {
    const eur = { day: 'd', currency: 'EUR', expenses: 1, income: 0 };
    const uah = { day: 'd', currency: 'UAH', expenses: 2, income: 0 };
    expect(mergeDayTotals([{ days: [eur, uah] }, {}])).toEqual([eur, uah]);
  });
});
describe('entryTitle', () => {
  it('falls back from the description to the category to a placeholder', () => {
    expect(entryTitle({ description: 'Lidl', category: 'Food' })).toBe('Lidl');
    expect(entryTitle({ description: '', category: 'Food' })).toBe('Food');
    expect(entryTitle({ description: null, category: null })).toBe(
      'No description'
    );
  });
});
it('leaves the account out on the account page', () => {
  expect(
    entryDetail(
      {
        category: 'Food',
        account: { name: 'Card' },
        user: { name: 'Vlad B', email: 'v@x' },
      },
      { account: false }
    )
  ).toBe('Food · Vlad');
});
```

- [ ] **Step 2:** `yarn test src/tests/lib/spending.test.ts` — FAIL.
- [ ] **Step 3: Implement**; `spending-page-client.tsx` calls `mergeDayTotals(pages)` (behaviour unchanged); `EntryRow` uses `entryTitle(entry)`; create `BackLink`.
- [ ] **Step 4:** `yarn test src/tests/lib/spending.test.ts` — PASS; `yarn type-check` exits 0.
- [ ] **Step 5: Commit** `refactor(ui): share the day totals and entry title`.

### Task 5: Account page queries

**Files:**

- Modify: `src/lib/queries/accounts.ts`
- Test: `src/tests/lib/queries/accounts.test.ts`

**Interfaces:**

- Produces: `getAccountOverview(householdId: string, accountId: string, ends: Date[]): Promise<AccountOverview | null>` — the same three reads as `getAccountsOverview` narrowed to one account (accounts `where: { householdId, id: accountId }`; entries and `groupBy` `where` gain `accountId` next to `account: { householdId }`); `null` when the account is not the household's. Share the body through one private function taking an optional `accountId`, so the list's behaviour is untouched.
- Produces: `getAccountMonthTotals(params: { householdId: string; accountId: string; from: Date; to: Date }): Promise<{ income: number; expenses: number }>` — one `db.transaction.groupBy({ by: ['type'], where: { accountId, account: { householdId }, date: { gte: from, lte: to } }, _sum: { amount: true } })`, summed as `Decimal`, out through `moneyToNumber()`; a missing type is `0`.

- [ ] **Step 1: Write the failing tests** (the mock already has `financialAccount.findMany`, `transaction.findMany`, `transaction.groupBy`)

```ts
describe('getAccountOverview', () => {
  it('reads only that account of the household', async () => {
    // findMany → one account; entries → one EXPENSE 42.30 on 2026-12-06
    const overview = await getAccountOverview('h', 'a1', ends);
    expect(db.financialAccount.findMany.mock.calls[0][0].where).toEqual({
      householdId: 'h',
      id: 'a1',
    });
    expect(db.transaction.findMany.mock.calls[0][0].where).toMatchObject({
      accountId: 'a1',
      account: { householdId: 'h' },
    });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toMatchObject({
      accountId: 'a1',
      account: { householdId: 'h' },
    });
    expect(overview?.line).toEqual([1000, 957.7]); // 957.70 now, 42.30 out on the 6th
  });
  it("is null for another household's or a missing account", async () => {
    db.financialAccount.findMany.mockResolvedValue([]);
    expect(await getAccountOverview('h', 'other', ends)).toBeNull();
  });
});
describe('getAccountMonthTotals', () => {
  it('sums money in and out in Decimal, for the household only', async () => {
    db.transaction.groupBy.mockResolvedValue([
      { type: 'INCOME', _sum: { amount: new Prisma.Decimal('0.10') } },
      { type: 'EXPENSE', _sum: { amount: new Prisma.Decimal('0.30') } },
    ]);
    const from = new Date('2026-11-30T23:00:00.000Z'),
      to = new Date('2026-12-31T22:59:59.999Z');
    expect(
      await getAccountMonthTotals({
        householdId: 'h',
        accountId: 'a1',
        from,
        to,
      })
    ).toEqual({ income: 0.1, expenses: 0.3 });
    expect(db.transaction.groupBy.mock.calls[0][0].where).toEqual({
      accountId: 'a1',
      account: { householdId: 'h' },
      date: { gte: from, lte: to },
    });
  });
  it('is zero both ways with no entries', async () => {
    db.transaction.groupBy.mockResolvedValue([]);
    expect(
      await getAccountMonthTotals({
        householdId: 'h',
        accountId: 'a1',
        from: new Date(0),
        to: new Date(1),
      })
    ).toEqual({ income: 0, expenses: 0 });
  });
});
```

- [ ] **Step 2:** `yarn test src/tests/lib/queries/accounts.test.ts` — FAIL.
- [ ] **Step 3: Implement** both functions; the existing `getAccountsOverview` tests keep passing unchanged.
- [ ] **Step 4:** Run the file — PASS.
- [ ] **Step 5: Commit** `feat(accounts): read one account's overview and month`.

### Task 6: The account page, and the old components gone

**Files:**

- Rewrite: `src/app/accounts/[id]/page.tsx`, `src/app/accounts/[id]/not-found.tsx`
- Create: `src/components/accounts/account-summary.tsx` (server), `src/components/accounts/account-entries.tsx` (client)
- Modify: `src/components/accounts/delete-account-button.tsx` (trigger style only), `src/constants/transactions.ts`
- Delete: `src/components/accounts/account-overview.tsx`, `account-insights.ts`, `recent-transactions.tsx`, `account-actions.tsx`, `src/components/transactions/transaction-list-item.tsx`, `transaction-action-menu.tsx` (only `transaction-list-item.tsx` imports it), `src/hooks/useAccountStatistics.ts`
- Modify: `src/hooks/useAccounts.ts`, `useTransactions.ts`, `useOfflineQueue.ts`, `useShoppingTrips.ts` (drop every `accountStatisticsKeys` import and invalidation)
- Test: `src/tests/lib/home.test.ts`

**Interfaces:**

- Consumes: `getAccountOverview`, `getAccountMonthTotals` (Task 5); `getAllTransactions({ householdId, accountId, timeZone, limit })`, `infiniteListKey` via `useInfiniteAllTransactions({ accountId, limit }, initialPage, initialPageAt)` (Task 3); `mergeDayTotals`, `entryDetail(e, { account: false })`, `BackLink` (Task 4); `formatMoney`, `formatSignedMoney` (Task 1); `accountTile`, `sparklinePoints`, `lastDayEnds`, `lastEntryLabel` (`src/lib/accounts-view.ts`); `zonedMonth` (`src/lib/time-zone.ts`); `groupByDay`, `EntryRow`, `RefreshOnChange`, `DeleteAccountButton`.
- Produces: `ACCOUNT_ENTRIES_LIMIT = 20` in `src/constants/transactions.ts`.

Page, top to bottom (server; signed out or not the household's → `notFound()`, as today; `generateMetadata` unchanged): `RefreshOnChange` with `page` set to the page's own path (`/accounts/<id>`); `BackLink label="Accounts" href="/accounts"`; `AccountSummary` card (tile, name, `accountTypeLabels[type]` · currency, balance in the heroes' style `text-5xl font-extrabold [font-stretch:75%]`, `text-destructive` when negative; the 30-day line from `overview.line` in a `viewBox="0 0 320 64"` SVG at `w-full h-16` with `preserveAspectRatio="none"` and `vector-effect="non-scaling-stroke"`; `lastEntryLabel(overview.lastEntry, now, zone)`); a "This month" card titled with `zonedMonth(now, zone).label`, "Money in" `formatSignedMoney(income, currency, 'in')` (`text-income`) and "Money out" `formatSignedMoney(expenses, currency, 'out')`, words beside both figures, no percentage; `AccountEntries` (day sections exactly as Spending's, `EntryRow` with `entryDetail(e, { account: false })`, a "Show more" `Button` calling `fetchNextPage()` while `hasNextPage`, an empty state "No entries yet. Tap + to log the first one."); actions: "Edit account" (`Link` styled as the primary button, full width, to `/accounts/${id}/edit`) and `DeleteAccountButton` full width, `min-h-11`, its 409 message unchanged. Reads run in one `Promise.all` with `now = new Date()` and `zone = await getRequestTimeZone()`; `AccountEntries` gets `initialPage`, `now.toISOString()` and `zone` as Spending's client does. Frame: `bg-background min-h-screen`, `mx-auto max-w-2xl`, white `bg-card rounded-2xl` cards, as `src/app/accounts/page.tsx`. `not-found.tsx`: the same frame, a heading "Account not found", one line, `BackLink label="Accounts" href="/accounts"` (no `Link` around a `Button`).

- [ ] **Step 1: Write the failing test**

```ts
it('renders the account page again on returning to it after a change', () => {
  expect(refreshOnArrival('/accounts/a1', true, '/accounts/a1')).toBe(true);
  expect(refreshOnArrival('/accounts/a1/edit', true, '/accounts/a1')).toBe(
    false
  );
  expect(refreshOnArrival('/accounts/a1', false, '/accounts/a1')).toBe(false);
});
```

- [ ] **Step 2:** `yarn test src/tests/lib/home.test.ts` — this passes already (the rule exists); it pins the page argument the account page relies on. Keep it.
- [ ] **Step 3: Implement** the page and components; delete the files listed; remove the statistics invalidations.
- [ ] **Step 4: Verify nothing is left behind:** `rg -n "account-overview|account-insights|recent-transactions|account-actions|transaction-list-item|transaction-action-menu|useAccountStatistics|accountStatisticsKeys" src` prints nothing; `yarn type-check`, `yarn lint` exit 0; `yarn test` passes with its counts (the statistics route test still runs: the route stays).
- [ ] **Step 5: Commit** `feat(accounts): rebuild the account page in the new look` (stage new, modified and deleted paths by name; `git rm` for the deletions).

### Task 7: The transaction page

**Files:**

- Create: `src/lib/transaction-view.ts`
- Rewrite: `src/app/transactions/[id]/page.tsx`
- Modify: `src/components/transactions/delete-transaction-button.tsx` (trigger style only)
- Delete: `src/components/transactions/transaction-details.tsx`
- Test: `src/tests/lib/transaction-view.test.ts`, `src/tests/lib/home.test.ts`

**Interfaces:**

- Produces: `transactionWhen(date: Date | string, zone: string): string` — `Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: zone })`.
- Consumes: `entryTitle`, `BackLink` (Task 4); `formatSignedMoney` (Task 1); `CategoryTile`, `accountTile`, `authorName`, `RefreshOnChange`, `getRequestTimeZone`.

Page (server; signed out → `redirect('/auth/signin')` as today; the existing household-scoped `findUnique` with `account { id, name, currency }` and `user: authorSelect`): `RefreshOnChange` with `page` set to `/transactions/<id>`; `BackLink label="Back"` (no `href`: it is reached from Spending, Home and the account page); a card with `CategoryTile` and the category name beside it ("No category" when empty), `entryTitle(t)` as the condensed title, the amount large via `formatSignedMoney(amount, currency, INCOME ? 'in' : 'out')`, `text-income` for income else `text-foreground` (as `EntryRow`), and the word "Income" or "Expense" beside it; a facts card, one row each: "Date" `transactionWhen(t.date, zone)`, "Account" (the account's tile and name, a link to `/accounts/${accountId}`), "Category", "Logged by" `authorName(t.user)` (row left out when empty); "Edit" (primary, full width, `/transactions/${id}/edit`, which the edit modal intercepts) and `DeleteTransactionButton` (destructive, full width, confirm kept). No client component renders a date, so the page cannot mismatch on hydration. Not found: the same frame, `BackLink label="Back"`, a heading "Entry not found", one line and a `text-link` link to `/transactions` — no shadcn `Card`.

- [ ] **Step 1: Write the failing tests**

```ts
describe('transactionWhen', () => {
  it("shows the day and time in the phone's zone", () => {
    expect(transactionWhen('2026-12-05T23:30:00.000Z', 'Europe/Berlin')).toBe(
      'Sun, 6 Dec 2026, 00:30'
    );
    expect(transactionWhen(new Date('2026-12-05T23:30:00.000Z'), 'UTC')).toBe(
      'Sat, 5 Dec 2026, 23:30'
    );
  });
});
// home.test.ts
it('renders the transaction page again on returning from its edit modal', () => {
  expect(refreshOnArrival('/transactions/t1', true, '/transactions/t1')).toBe(
    true
  );
  expect(
    refreshOnArrival('/transactions/t1/edit', true, '/transactions/t1')
  ).toBe(false);
});
```

- [ ] **Step 2:** `yarn test src/tests/lib/transaction-view.test.ts` — FAIL (module missing).
- [ ] **Step 3: Implement**; delete `transaction-details.tsx` (`useTransaction` keeps no caller; leave the hook, `useUpdateTransaction` still writes its cache).
- [ ] **Step 4:** Both test files PASS; `rg -n "transaction-details" src` prints nothing; `yarn type-check` exits 0.
- [ ] **Step 5: Commit** `feat(transactions): rebuild the transaction page`.

### Task 8: Docs

**Files:**

- Modify: `CLAUDE.md`, `docs/parking-lot.md`

- [ ] **Step 1: CLAUDE.md.** In "Shell and dashboard": replace "the account page still uses the old `transaction-list-item.tsx`" (Spending paragraph) and "The account page (`/accounts/[id]`) still uses `account-overview.tsx`, `account-insights.ts` and the statistics API (`src/hooks/useAccountStatistics.ts`)" (Accounts paragraph) with a short account-page entry: server page over `getAccountOverview()` and `getAccountMonthTotals()`, entries through `GET /api/transactions?accountId=` (`AccountEntries`, `mergeDayTotals()`), `RefreshOnChange`. Add the transaction page (`/transactions/[id]`: server page, `transactionWhen()` in `src/lib/transaction-view.ts`, `RefreshOnChange`). In "Modals", drop "and `accountStatisticsKeys` in `src/hooks/useAccountStatistics.ts`". Beside `formatMoney()`: negatives use U+2212 (`MINUS`), and a signed amount goes through `formatSignedMoney()`, never a glued `'-'`.
- [ ] **Step 2: Parking lot**, one row in the file's format (date `2026-12-06`, source "redesign finish PR B (feat/ui-detail-pages)", blocks family trial "no"): "`GET /api/accounts/[id]/statistics` (and `src/tests/api/accounts.statistics.route.test.ts`) has no caller since the account page was rebuilt; remove it as its own API change. `useAccount()`, `useTransaction()` and `useAccountTransactions()` also lost their readers (`GET /api/accounts/[id]/transactions` stays: smoke cleanup uses it)." Run `yarn prettier --write docs/parking-lot.md CLAUDE.md` (the table is aligned by Prettier).
- [ ] **Step 3:** The 2026-12-01 row about `<Link>` around `<Button>` in `src/app/accounts/[id]/` is resolved by Task 6: say so in the PR description and leave the row for Vlad to clear.
- [ ] **Step 4: Commit** `docs: describe the rebuilt detail pages`.

### Task 9: Verify and screenshot

- [ ] **Step 1:** In one message, four parallel runs: `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test`. Record each exit code and the test summary (files, tests, failures). All 0.
- [ ] **Step 2:** `yarn build` alone; exit 0.
- [ ] **Step 3: Screenshots** at 390×844, light and dark, against `next start` with a minted session. Copy `/tmp/claude-1000/s/779248918258/scratchpad/{start.sh,mint.cjs,shot.cjs,ids.cjs}` to this session's scratchpad and change `start.sh`'s `cd` (and the `mint.cjs` path argument) from `.claude/worktrees/review-redesign` to `.claude/worktrees/ui-detail-pages`; keep port 3005. Run `start.sh` as a background command, mint (`node --env-file=.env <scratchpad>/mint.cjs <worktree>`), then `node shot.cjs light <paths…>` and `node shot.cjs dark <paths…>` over: `/dashboard`, `/accounts`, `/accounts/new`, `/accounts/<seed id>`, `/accounts/<the account with most entries>` (then click "Show more" once), `/accounts/does-not-exist`, `/transactions`, `/transactions/<an expense id>`, `/transactions/<an income id>`, `/transactions/does-not-exist`. Read every image. Each `errors` array in shot's JSON is `[]`. Look for: `−` on negative figures and day totals, Home tiles on one line, two-line account names, no percentage on the account page, both pages in the frame in dark mode.
- [ ] **Step 4: By hand** (Playwright, signed in): edit a seed transaction in the modal, go back, the page shows the new amount; delete an added entry from its page, land on the previous page; try deleting a seed account with a balance, see "Balance must be zero before deletion.". Delete only what you added (CLAUDE.md smoke rules). Stop the server with `pkill -f next-server`.
- [ ] **Step 5:** If the tile thresholds needed changing, change them and their test, re-run Step 1, commit `fix(ui): …`.

### Task 10: Branch reviews

- [ ] **Step 1:** In one message: a `task-reviewer-capable` whole-branch review of `origin/master...HEAD` against the spec's PR B section and this plan; and a `security-reviewer` pass on the same range, pointed at `src/lib/queries/accounts.ts` (`getAccountOverview`, `getAccountMonthTotals`), `transactionListWhere`'s `accountId` and `GET /api/transactions?accountId=` (another household's id must yield nothing; the id never reaches SQL unparameterised).
- [ ] **Step 2:** Fix findings in the main session, each with its test; re-run Task 9 Steps 1–2 with counts; commit per fix.
- [ ] **Step 3:** Push (`git push -u origin feat/ui-detail-pages`); the PR description (drafted for Vlad's approval before posting) lists the screenshots, the counts, the parked statistics API and the resolved Link-in-Button row. Vlad looks on his phone before merge.
