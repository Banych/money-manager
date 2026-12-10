# Spending list total and the "No category" filter

Self-approved overnight (night 20261210-002933-a99bada3) after an Opus
review and the plan-checker; Vlad reviews it in the morning.

Parking-lot row dated 2026-12-02: "The transaction list shows no sum, so
checking a report total against the list means adding by hand; the "No
category" report row has no list to compare with (no empty-category
filter)".

Lane: standard (ship profile), with risk paths (`src/lib/queries/**`,
`src/app/api/**`). No capable-tier file is touched: the `GET` handler of
`src/app/api/transactions/route.ts` sits in a capable-tier path, so that
edit is made in the main session on Opus. No schema change. The API change
is additive (one optional query parameter, one optional response field).

## Acceptance criteria

1. With any filter set, Spending shows one line under the chips: the number
   of entries the filters match and their totals per currency (money out,
   money in), worked out by the server over the whole filtered list, not
   the pages loaded so far. Household-wide, so transfer sides are left out
   of the totals, as the day totals do.
2. The category picker offers "No category". It lists the entries with no
   category, transfer sides left out (they have no category but are not
   uncategorised spending). Its chip reads "No category" and removes like
   the category chip. In the URL and the API it is `uncategorized=1`.
3. The monthly report's "No category" rows (expenses and income) link to
   that list with the same type, currency and dates, so the list's total
   equals the row.

## Design calls (reversible, logged in the night's ledger)

- **A separate parameter, not a sentinel category.** `category` is free
  text in the validators (statement imports can carry any name), so a
  value such as `none` could collide with a real category.
  `uncategorized` takes only `1`.
- **`uncategorized` wins over `category`** when both arrive (an edited
  URL): `transactionListWhere()` reads `category: null`. The validator
  cannot refuse the pair with an object-level refine, because
  `transactionWeekQuerySchema` is built with `.omit()`, which zod 4
  refuses on a refined object. The client never sends both:
  picking either clears the other.
- **The total line shows only while a filter is set.** An all-time total
  of the unfiltered list is noise; the point is to compare a filtered list
  with a report figure. Cheap to change.
- **Totals on page 1 only**, as `totals` on the list answer
  (`getAllTransactions({ withTotals: true })`); later pages do not carry
  it, and the client reads the first page's.
- **Totals reuse `sumTransactionGroupsByCurrency()`** over a `groupBy` of
  account and type, as `getTransactionTotals()` does, so they are summed
  in `Decimal` per currency the same way the report is.
- **The account page is unchanged**: it never asks for totals, and its
  filters have no category.

## Steps

1. **Validator.** `transactionQuerySchema` gains `uncategorized`:
   `z.literal('1').optional().transform(v => (v ? true : undefined))`.
   The week schema inherits it. Tests in
   `src/tests/lib/validators/` (the query validator's file, or a new one):
   `'1'` → `true`, absent → `undefined`, `'true'`/`'0'` → refused.
2. **Where.** `TransactionListParams` gains `uncategorized?: boolean`.
   `transactionListWhere()`: `uncategorized` → `category: null` plus
   `notTransferSide` (and `category` ignored); else the existing
   `category` filter. Tests in
   `src/tests/lib/queries/transactions.days.test.ts`: the where with
   `uncategorized`, with both set, and the week totals' where with it
   (`transactions.week.test.ts`, through `getWeekTotals`'s filters type).
3. **Totals.** `getAllTransactions()` takes `withTotals?: boolean`; on
   page 1 it runs `db.transaction.groupBy({ by: ['accountId', 'type'],
where, _sum: { amount: true }, _count: { _all: true } })` (with
   `notTransferSide` appended under the same rule as the day totals:
   `!accountId && !type`), reads the accounts' currencies under the
   household, and returns `totals: sumTransactionGroupsByCurrency(...)`.
   Tests (mocked `groupBy` and `financialAccount.findMany`): totals on
   page 1 with the list's where, none on page 2 or without the flag,
   transfer sides appended only household-wide without a type.
4. **Route and page.** `GET /api/transactions` and
   `src/app/transactions/page.tsx` pass `withTotals: true`. Route test:
   `uncategorized=1` reaches `getAllTransactions` as `true`, and
   `withTotals: true` is passed.
5. **Client data.** `TransactionsListResponse` gains `totals?:
TransactionTotals`; `fetchAllTransactions` sends `uncategorized=1`;
   `infiniteListKey()` and the global list key include it.
6. **Rules** (`src/lib/spending.ts`): `SpendingFilters.uncategorized`,
   in `FILTER_KEYS` (URL `1`); `pickCategory` clears it;
   `pickNoCategory(filters)` sets it and drops `category`, keeping the
   type; `activeChips` shows "No category" under the `category` key;
   `withoutChip('category')` clears both; `listTotalLine(totals)`:
   "1 entry" / "12 entries", then each currency's out and in through the
   same rule as `dayTotalLine()` (shared helper, never summed across
   currencies). Tests in `src/tests/lib/spending.test.ts`.
7. **Screens.** `filter-chips.tsx`: a "No category" item (value
   `none`) after the type groups; the select shows it while
   `uncategorized`. `spending-page-client.tsx`: the total line under the
   chips while filtered and the first page has `totals`
   (`aria-live="polite"`). `reportListHref()` takes `category: string |
null`; null sends `uncategorized=1` instead of `category`; the report
   page's income rows and `category-list.tsx` link every row. Tests in
   `src/tests/lib/report-link.test.ts`.
8. **Docs.** CLAUDE.md: the Spending bullet (the total line,
   `uncategorized`) and the report bullet (the "No category" rows link
   too); the parking-lot row marked done.

## After review (Opus design review: APPROVE WITH CHANGES; plan-checker: 6 defects; all taken)

- **"No category" is `category: null` or `''`**: the report folds `''` into
  its "No category" row (`group.category || null`), so the filter is
  `OR: [{ category: null }, { category: '' }]` (no other `OR` in that
  where). The app's writes never store `''`; older or imported rows might.
- **`filtersToQuery` writes `'1'`** for `uncategorized`; the round trip
  through `filtersFromParams` is tested (the week strip's cache key and
  query use it too).
- **`filtersFromParams` drops `category` when `uncategorized` is set**, so
  an edited URL gets one chip, matching what the server applies.
- **The count is the totals' count** (the rows summed). Without a type or
  "No category" the list shows transfer sides the totals leave out; then
  the line says "transfers left out" after the count.
- **`GET /api/transactions` passes `withTotals: !accountId`**: the account
  page's requests run no extra query. Route tests: the db mock gains
  `groupBy` and `financialAccount.findMany`; assertions go through the db
  calls (the where of `findMany` and `groupBy`), including the twin of the
  report-equality test for `type=INCOME&uncategorized=1`, and `?accountId=`
  never calling `groupBy`.
- **One totals helper**: `getTransactionTotals()` and the list totals share
  `sumTotalsWhere(where, householdId)` (the `groupBy`, the household's
  account currencies, `sumTransactionGroupsByCurrency`), not a third copy.
- **The picker's value is `__none__`**, as the entry forms' `NO_CATEGORY`,
  checked before the `type:category` split.
- **`GET /api/accounts/[id]/transactions`** parses with the same schema and
  ignores `uncategorized` (`getAccountTransactions()` has no category
  rule change); nothing sends it there. Accepted.
- Docs also update the comments that say only named categories link
  (`category-list.tsx`, the report page) and the `transactionListWhere()`
  docstring. One capable-tier file is edited (the `GET` handler of
  `src/app/api/transactions/route.ts`), in the main session on Opus.

## Verify

`yarn test`, `yarn run lint`, `yarn run format:check`, `yarn run
type-check` in parallel, then `yarn run build`. No browser check
overnight is possible against the shared test database without a signed-in
browser on the phone; left to the morning (the real-target line).
