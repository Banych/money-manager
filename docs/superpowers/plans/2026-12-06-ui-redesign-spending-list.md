# UI redesign, Spending list PR (3a): Implementation Plan

> Executed inline in the main session (superpowers:executing-plans), as the Home PR was.

**Goal:** Turn `/transactions` into the redesign's Spending list: entries
grouped by the phone's local day, each day headed by its full total per
currency, the filters as chips, rows in the new look. The week strip is the
next PR (3b), by Vlad's decision of 2026-12-06 to split the screen in two.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`,
"Decisions made in the brainstorm" (Spending), "The plan of PRs" item 3,
"Settled after the builder check" (time zone, Spending scope). Mockup:
`docs/superpowers/specs/2026-12-05-ui-redesign/dashboard-and-spending.png`,
option 1. Branch `feat/ui-spending`, cut from `origin/master` at
`2eb1c01`.

## Acceptance criteria (agreed in chat, 2026-12-06)

1. `/transactions` groups entries by the day in the phone's zone, newest
   first; each day header shows that day's total per currency (expenses and
   income, never added across currencies) from a database read with the
   list's filters, so a day split across pages shows its full total.
2. Today's filters are chips (type, category, dates, search, and the
   currency the report's links set), each removable; the URL keeps them, so
   a report row still lands on a list whose sum equals it.
3. Rows: category tile, description, category · account · author, amount;
   tokens only, 44px, linking to the details page. The old list item stays
   for the account page until the Accounts PR.
4. `startOfDay()` returns a day's first real instant where the clock skips
   midnight (parking lot, 2026-12-06).

### Departures and readings (my calls, revisitable)

- **Day totals are read, not grouped, in SQL.** The plan in chat said one
  raw query grouping by `AT TIME ZONE`. Built instead: one Prisma read of
  the rows on the days a page touches (the instants from the first day's
  start to the last day's end in the phone's zone, ANDed with the list's own
  `where`), summed per day and currency in `Decimal`. The filters are then
  the list's `where` itself, not a SQL copy of it that could drift, and the
  zone never reaches SQL. The read is bounded by the page: rows between a
  page's first and last entry are that page's rows, plus the rest of its two
  edge days.
- A day header shows expenses and income separately ("−€61.20 · +€2,400.00"),
  in the muted text colour (green on the grey ground fails AA).
- The mockup's "Both of us" and "All accounts" chips are not built: those
  filters do not exist.
- The list orders by date, then id, so a page boundary between entries with
  the same time is stable.

## Review Focus

1. A day split across two pages: its header shows the whole day's total on
   both pages.
2. An entry at 00:30 Berlin (23:30 UTC the day before) is in the Berlin day.
3. A report link (type, category, currency, dates) still yields a list whose
   rows sum to the report's row, and the day totals respect the same filters.
4. The `tz` cookie and every query param are untrusted: the zone passes
   `resolveTimeZone()` and reaches only `Intl`; the filters reach Prisma only
   through the validated `transactionListWhere()`.

## Steps

1. Time zone: fix `startOfDay()`; add `localDay()` and `dayRange()`.
   Tests: Havana 2026-03-08 (first instant 05:00Z), Santiago 2026-09-06,
   Azores 2026-03-29, Berlin 00:30.
2. `transactionListWhere()` shared by `getAllTransactions()` and
   `GET /api/transactions` (which now calls `getAllTransactions()`).
3. `getDayTotals()` and `days` on the list result when a zone is given;
   the API passes `getRequestTimeZone()`.
4. Screen rules in `src/lib/spending.ts` (day groups, labels, totals line,
   chips and URL params), with tests.
5. The page and `src/components/spending/`; the row shared with Home's
   latest entries; the old page client, filters and filter header deleted.
6. Checks (lint, format, type-check, test in parallel; build alone), then
   the real app at 390×844 on `nonprod`.
7. Docs: `CLAUDE.md` code map, the parking-lot row; reviews; PR text.
