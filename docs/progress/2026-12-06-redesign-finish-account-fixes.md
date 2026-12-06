# 2026-12-06: redesign finishing pass, PR A (account fixes)

Plan: `docs/superpowers/plans/2026-12-06-redesign-finish-a-account-fixes.md`
(on the `docs/redesign-finish-spec` branch). Run from the phone (Pocket
Shell, arm64), `nonprod` after `yarn seed:nonprod`.

## Error 418 on the transaction pages: cause

`yarn dev` on port 3005 with `TZ=UTC` on the server, headless Chromium with
`timezoneId: 'Europe/Berlin'` and a `tz=Europe/Berlin` cookie. React's dev
build printed the differing text (+ client, − server):

| Page                            | Where                     | Client           | Server           |
| ------------------------------- | ------------------------- | ---------------- | ---------------- |
| `/transactions/seed-tx-01`      | details card, "Created …" | 2026-12-05 22:16 | 2026-12-05 21:16 |
| `/transactions/seed-tx-01/edit` | `DateTimePicker` button   | 2026-12-05 13:00 | 2026-12-05 12:00 |
| `/transactions/new`             | `DateTimePicker` button   | 2026-12-06 12:42 | 2026-12-06 11:42 |

Control: the same three pages with the browser in UTC logged no page error.
So `formatDateTime()` printed in each side's own zone. Fix: it takes the
request's zone, passed from `getRequestTimeZone()` as a prop.

After the fix: dev, server UTC, browser Berlin → no page error on the three
pages; the same with no `tz` cookie (server and client both UTC on the first
render). `next start` with `TZ=America/New_York` and the browser in Berlin →
no page error on 8 pages × light and dark.

Not seen but possible: `/transactions/new` defaults its date to `new Date()`
at render, so a minute boundary between the server render and hydration
would still differ (deferred).

## Currency rule through the API (`next start`, minted session cookie)

- `POST /api/accounts` EUR, PLN, UAH, USD: 201 each.
- `PUT` a rename with the same `currency`: 200, currency kept (4 of 4).
- `POST /api/transactions` on the PLN account: 201. A rename sending the
  same currency: 200. `PUT { currency: 'EUR' }`: 409 "This account has
  entries, so its currency can't change"; stored currency still PLN.
- The empty USD account to EUR: 200.
- Cleanup: entry deleted (200), balances zeroed (200), accounts deleted (204
  × 4). An older "Smoke shop" account (2026-12-04, two entries) is still on
  `nonprod`; not from this run.

## Lock before insert

On `master` a currency check under the account lock could miss an entry
being added: `lockAccountForBalanceWrite()` is `FOR NO KEY UPDATE`, which an
insert's foreign-key `FOR KEY SHARE` does not wait for, and both entry
creates locked the account only in the recompute, after inserting. Both now
take the lock before inserting (plan Task 4; the spec's PR A section records
the same finding). `FOR UPDATE` on the currency path was rejected because it
brings back the create-versus-lock deadlock `balance.ts` documents.

## The receipt page

The branch review found one more caller printing a server-rendered date
without the zone: the receipt's payment line
(`receipt-page-client.tsx`). Dev, server UTC, browser Berlin, a trip with a
payment: + "2026-12-04 09:30 · paid €14.37 …" / − "2026-12-04 08:30 · paid
€14.37 …". After passing the zone: no page error on that receipt or on one
without a payment.
