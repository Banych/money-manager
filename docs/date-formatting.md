# Date & Time Formatting Standard

Date and time display goes through `src/lib/date.ts` and `src/lib/time-zone.ts`. The helpers that take a zone are plain `Intl` (through `calendarDate()` and `wallTime()`); `formatISO`, `formatRelative` and `daysAgo` are dayjs in the process's zone, so they are not safe in a client component the server renders too.

## Goals

- Eliminate hydration mismatches caused by locale-dependent rendering.
- Provide a single place to adjust formatting (future i18n / timezones).
- Ensure consistent semantics for _relative_ vs _absolute_ date displays.

## Utilities (`src/lib/date.ts`)

| Helper                                | Purpose                                 | Output Example  |
| ------------------------------------- | --------------------------------------- | --------------- |
| `formatISO(date)`                     | Canonical short date (storage/display)  | `2025-08-15`    |
| `formatRelative(date)`                | Relative description                    | `3 days ago`    |
| `formatShort(date, timeZone)`         | Compact UI label, in the zone           | `15 Aug`        |
| `formatShortDateTime(date, timeZone)` | Day and time for a heading, in the zone | `15 Aug, 13:45` |
| `daysAgo(date)`                       | Numeric diff (days)                     | `3`             |

All helpers accept `Date | string | number`. The two that take `timeZone`
get the request's zone (`getRequestTimeZone()` on the server, passed down as
a prop), so the server and the phone print the same day.
`transactionWhen()` (`src/lib/transaction-view.ts`) and `dayLabel()`
(`src/lib/time-zone.ts`) are the longer forms.

## Component-Level Helpers

- `formatLastActivity` (in `account-insights.ts`): Provides activity phrases (`Used today`, `Used yesterday`, `Used <n> days/weeks ago`).

## API Date Shapes

- API routes should return ISO date strings (YYYY-MM-DD or full ISO timestamps) without locale formatting.
- Example: stats endpoint balance history now sends `{ date: 'YYYY-MM-DD', balance: number }` via `formatISO`.

## Do / Don’t

**Do**

- Keep a form's date field as a full ISO timestamp (`date.toISOString()`), for
  the default value and on change. A string without an offset, such as
  `2025-08-15 13:45`, is read in the server's timezone (UTC on Vercel):
  "now" from UTC+2 was rejected as future and UTC−5 saved hours early.
- The transaction validators reject a date without `Z` or an offset
  (`z.iso.datetime({ offset: true })`), so a form that regresses fails loudly.
- The create validator allows a date up to 5 minutes past the server's clock
  (`FUTURE_DATE_TOLERANCE_MS`), for a phone clock that runs ahead.
- Pass the request's zone to every date a page prints; never format in the
  process's zone (UTC on Vercel).
- Use `formatRelative` in time-elapsed badges / feed contexts when desirable.
- Keep raw timestamps (`Date` objects / ISO strings) in data layer & only format at the presentation layer.

**Don’t**

- Don’t call `toLocaleDateString` or `toLocaleString` directly in components.
- Don’t slice ISO strings manually (`split('T')[0]`).
- Don’t persist pre-formatted strings in the database.

## Rationale

Browser locale formatting caused SSR/CSR mismatches (e.g., `21.07.2025` vs `21/07/2025`). Centralizing logic lets us enforce deterministic output and later plug in i18n or timezone conversion (e.g., user settings) with minimal churn.

## Migration Checklist (Completed)

- [x] Introduced `dayjs` + helpers.
- [x] Replaced all `toLocaleDateString` / `toLocaleString` in account & stats components.
- [x] Refactored stats API to use `formatISO` for balance history.
- [x] Updated transaction form default date (ISO with offset since 2026-12-01).
- [x] Converted transaction detail page.
- [x] Added docs.

## Future Enhancements

- Add `formatMonthYear` helper for monthly summaries.
- Introduce i18n layer (e.g., `next-intl`) and map helper output to localized strings.
- Add unit tests around relative boundary conditions (0,1,6,7,30 days).

## Testing Suggestions

- Snapshot render components that include dates to ensure stable formatted output.
- Unit test relative functions at controlled fixed `now` (mock `dayjs` or use injectable clock).

## Quick Reference

```
import { formatISO, formatShort, formatRelative } from '@/lib/date';
formatISO('2025-08-15T10:30:00Z'); // 2025-08-15
formatShort(Date.now(), 'Europe/Lisbon'); // 15 Aug
formatRelative(new Date(Date.now() - 3*86400000)); // 3 days ago
```
