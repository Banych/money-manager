# UI redesign, Spending week strip PR (3b): Implementation Plan

> Executed inline in the main session (superpowers:executing-plans), as the
> Spending list PR (3a) was.

**Goal:** Put the redesign's week strip on top of the Spending list
(`/transactions`): one week, Monday to Sunday in the phone's zone, a bar per
day stacked by category colour, arrows or a swipe between weeks, and a tap on a
day that jumps to its group.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`,
"Decisions made in the brainstorm" (Spending), "The plan of PRs" item 3,
"Settled after the builder check" (time zone, Spending scope), "Left to the
builder" (the swipe; sharing a week component with Home). Mockup:
`docs/superpowers/specs/2026-12-05-ui-redesign/dashboard-and-spending.png`,
option 2. Branch `feat/ui-spending-week`, cut from `origin/master` at
`08683c4`.

## Acceptance criteria (agreed in chat, 2026-12-06)

1. A strip on top of `/transactions` shows one week, Monday to Sunday in the
   phone's zone: a cobalt hero ("This week, 1–7 Dec", or the week's dates)
   with the week's total, and seven bars stacked by category colour, today
   marked, days still to come empty. Its totals are a database read under the
   list's own filters, never the rows loaded so far.
2. Arrows (44px) or a sideways swipe move to the previous or next week; "next"
   stops at the current week; `?week=` keeps the week in the URL.
3. Tapping a day with entries jumps to its group in the list, loading pages
   first when it is not loaded yet.
4. One currency, never summed across: the filter's currency when set,
   otherwise the one with the most expense entries that week (Home's rule),
   with currency chips when two currencies have spending.

### Departures and readings (my calls, revisitable)

- **A swipe changes only the strip.** The spec says a swipe also loads the
  list down to that week; loading pages on every swipe fetches with nothing
  on screen showing it. A tap on a day loads and jumps.
- **A jump fetches pages** until the day is loaded, rather than setting a
  date filter: the strip follows the filters, so a date chip would cut the
  strip down too.
- **The strip follows every filter, but shows expenses**, or income under the
  Income type filter (an Income filter would otherwise leave it empty).
- **No week component shared with Home**: Home shows a month; they share the
  category colours only.

## Review Focus

1. A week across a clock change (Berlin 2026-03-23 to 29) and across a
   month or year end: the bounds are the Monday's first and the Sunday's last
   instant in the zone.
2. The strip's totals and the list's rows agree for the same filters and
   currency.
3. `?week=`, the filters and the `tz` cookie are untrusted: the week is a
   checked `YYYY-MM-DD`, the zone passes `resolveTimeZone()`, the filters
   reach Prisma only through `transactionListWhere()`, owner filter is
   `session.user.householdId`.

## Steps

1. Time zone: `weekStart()`, `addDays()`, `weekRange()`.
2. `getWeekTotals()` in `src/lib/queries/transactions.ts`.
3. `GET /api/transactions/week` with `transactionWeekQuerySchema`.
4. Screen rules in `src/lib/spending-week.ts`.
5. `useWeekTotals()`, the `WeekStrip` component, the server page's first week.
6. Swipe and jump in the Spending page client.
7. Checks (lint, format, type-check, test in parallel; build alone), then the
   real app at 390×844 on `nonprod`.
8. Docs: `CLAUDE.md` code map; reviews; PR text.
