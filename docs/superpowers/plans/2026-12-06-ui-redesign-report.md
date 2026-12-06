# UI redesign, Report PR (5): Implementation Plan

> Executed inline in the main session, overnight under Vlad's go-ahead of
> 2026-12-06 to finish the redesign, open the PRs and merge them after the
> checks and a clean review.

**Goal:** Turn `/reports` into the redesign's Report: the month at a glance
in one currency (option 1) with the six-month trend (option 2) below, in the
phone's zone.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`,
"Decisions made in the brainstorm" (Report), "The plan of PRs" item 5,
"Settled after the builder check" (time zone, report comparison). Mockup:
`docs/superpowers/specs/2026-12-05-ui-redesign/report.png`. Branch
`feat/ui-report`, cut from `origin/master` at `435a7ef`.

## Acceptance criteria

1. Currency chips above a cobalt hero: the month with arrows, what went out
   in that currency, a bar by category colour, income and what is left
   ("Over by" when spending passed income). Never summed across currencies.
2. Expense categories ranked, each with its bar against the largest and its
   change against last time: the month in progress against last month by
   the same day, a past month against the whole month before, "new" when
   nothing was spent in it then. Each named category still opens a Spending
   list whose sum equals it.
3. Months are the phone's (`tz` cookie through `getRequestTimeZone()`), for
   the report and its links.
4. A six-month trend of expenses by category for the chosen currency, the
   chosen month and the five before it; a tap on a month opens it.

## Departures and readings (my calls, revisitable)

- **No new query:** every figure is `getCategoryTotals()`, run once per trend
  month (six) plus once for the same-day comparison. Seven grouped reads on
  a household's rows; a single grouped query by month would need the zone in
  SQL, which the earlier PRs kept out.
- **Income stays** as its own list below the expenses (the mockup shows
  expenses only; dropping income's links would lose a feature).
- The currency defaults to the one with the most expense entries this month
  (Home's rule), then currencies with income only; a `?currency=` with
  entries in any of the six months is kept, so a chip still works on a
  month where that currency has none.
- Short month names are fixed three-letter ones (en-GB writes "Sept").

## Steps

1. `monthRange()` in `src/lib/time-zone.ts`; `parseMonth()` takes the zone,
   `monthsEndingWith()`; tests.
2. `src/lib/report.ts` (`reportCurrencies()`, `categoryChange()`,
   `categoryRows()`, `heroFooter()`, `trendColumns()`, `reportHref()`); tests.
3. `src/components/reports/`: the hero, the category list, the trend.
4. The page.
5. Checks, a real-app run (a report link's list sum against the row), the code
   map, the parking lot, the whole-branch and security reviews, the PR.

## Review Focus

1. A report link (type, category, currency, Berlin month bounds) yields a
   list whose rows sum to the row.
2. The `tz` cookie and `?month=`/`?currency=` are untrusted: the zone passes
   `resolveTimeZone()`, the month a strict pattern (years from 1970), the
   currency only selects among the household's own totals.
3. A month across a clock change starts and ends at the right offsets.
