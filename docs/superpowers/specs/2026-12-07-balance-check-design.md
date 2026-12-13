# Balance check — design

Date: 2026-12-07. Status: draft for Vlad's approval.
Origin: the UI redesign's item 7 ("Balance check",
`docs/superpowers/specs/2026-12-05-ui-redesign-design.md`), left out of the
redesign because it changes stored data. Ordered before transfers between
accounts (Vlad, 2026-12-07). Ships as one PR.

## Why

The trial's success test has two halves (`docs/family-plan.md`): the habit,
and **correct numbers**, meaning the app's balance per account and currency
matches the bank apps at the end of the month. Today nothing records whether
anyone compared the two, or by how much they differed. Finding a gap on
2 January leaves no time to fix it, and no history to show where it started.

The balance check lets either partner confirm, during the trial, that an
account matches the bank app. Each check records the bank's figure, so
a mismatch stays visible until it is fixed and the history shows when the
app drifted.

## Goals

1. On an account's page, a person taps **Matches bank?**, types the figure
   the bank app shows, and saves. The app records a check: the account, who
   checked it, when, the bank's figure, and the app's figure at that moment.
2. When the two figures are equal, the check is a match. When they differ,
   the screen says by how much and offers two fixes:
   - **Add the missing entry.** It opens the add-entry form for this
     account, prefilled with the difference. An expense when the app is
     higher, income when it is lower.
   - **Set the balance to the bank's figure.** It adjusts `openingBalance`,
     the same way the existing account edit does, and records a new check
     (see API).
3. The Accounts list shows each account's newest check on its row:
   "Matched 2 days ago", "Off by €3.20 (Tue)", or "Not checked yet". An
   account is flagged when its newest check is a mismatch, or its newest
   match is more than 7 days old, or it was never checked. The date shown is
   the newest check's date.
4. The account page lists that account's recent checks: date, who, both
   figures, and the difference.
5. The success test (`scripts/success-test.sh` over
   `src/lib/trial/success-test.ts`) also prints each account's last check
   (when, by whom, bank figure, app figure), so the end-of-trial comparison
   can start from it.

## Non-goals

- No import or reading of bank data. The figure is typed by hand.
- No reminders or notifications. The flag on the Accounts list is the only
  nudge.
- No editing or deleting of a check. A wrong check is followed by a new one.
  Checks go when their account is deleted.
- No CSV export of checks (revisitable: `src/lib/csv.ts` can gain one).
- No transfers. That is the next PR, with its own design.

## Anti-goals

- A check never changes a balance by itself. Only the two explicit fixes
  write money, and the balance fix is a separate tap after the mismatch.
- A check never appears among entries, in Spending, on Home, in the Report
  or in the transaction CSV. This is why a check is not stored as a special
  transaction.
- The app's figure in a check is never taken from the client. The server
  works it out when it records the check.

## Approaches considered

1. **The last check only, as fields on the account** (`lastCheckedAt`,
   `lastCheckedById`, `lastBankBalance`). Smallest change, but each check
   overwrites the one before it: when and by how much the app was off is
   lost, which is most of the value of recording the bank's figure.
2. **One row per check in a new table.** Keeps every check with both
   figures. The newest row is the account's status. The migration only adds
   a table, so the code still running on production before the merge
   ignores it. **Picked by Vlad.**
3. **A check as a special transaction.** It would mix into balances, sums
   and reports, which the anti-goals exclude. Rejected.

## Data

A new table, `AccountCheck` (migration `<timestamp>_account_checks`, additive
only):

| Column        | Type                                     | Notes                                                  |
| ------------- | ---------------------------------------- | ------------------------------------------------------ |
| `id`          | cuid                                     |                                                        |
| `householdId` | FK `Household`                           | Every owner filter reads it, as on the shopping tables |
| `accountId`   | FK `FinancialAccount`, on delete cascade |                                                        |
| `userId`      | FK `User`                                | Who checked                                            |
| `checkedAt`   | timestamptz, default now                 |                                                        |
| `bankBalance` | `DECIMAL(14,2)`                          | As typed, rounded to cents                             |
| `appBalance`  | `DECIMAL(14,2)`                          | The app's figure at `checkedAt` (below)                |
| `currency`    | text                                     | The account's currency at `checkedAt`                  |

Index on `(accountId, checkedAt)`. A match is `bankBalance = appBalance`.
That is worked out when read, not stored.

**The app's figure** is the account's balance **as of now**: the stored
balance less the entries dated after `checkedAt` (the bank cannot know
about those yet). This is the same rule `dailyBalances()` uses for the
balance line. The server works it out in `Decimal`, inside the request that
records the check.

The migration gets read-only checks in `scripts/migration-checks/`
(`migrate-prod.sh` runs them): the table exists, its foreign keys and index
are in place, and it has no rows. Vlad runs it on `prod` before the merge,
as for every migration.

## API

- `POST /api/accounts/[id]/checks` with `{ bankBalance }` records a check
  and answers it with its difference. Errors: 401 signed out, 404 for an
  account outside the household, 400 for a figure outside the account
  balance limits (`MAX_ACCOUNT_BALANCE`).
- `POST /api/accounts/[id]/checks` with `{ bankBalance, setBalance: true }`
  is the balance fix. In one database transaction, under
  `lockAccountForBalanceWrite()`, the server:

  1. Works out the target balance itself: the bank's figure plus the net of
     entries dated after now.
  2. Sets `openingBalance` and `balance` so the account holds that target.
  3. Records the check, which now matches.

  The client sends only the bank's figure. The opening-balance calculation
  that `PUT /api/accounts/[id]` does today moves into a shared helper in
  `src/lib/transactions/balance.ts`, which both routes call. Both files are
  on the capable tier.

- `GET /api/accounts/[id]/checks` returns the account's checks, newest
  first, with a cap (builder's choice, around 20).
- Both new routes go through `getAuthSession()`, return 401 on their own,
  and filter by `householdId` (the auth guards spec).

## Screens

**Account page** (`/accounts/[id]`): under the summary, a "Bank check" block.

```
Bank check                       Matched 2 days ago · Vlad
[ Matches bank? ]

Recent checks
Dec 7  Vlad   bank €549.27  app €546.07  off by €3.20
Dec 9  Vlad   bank €549.27  app €549.27  matched
```

Tapping **Matches bank?** opens a small form: the bank figure (a decimal
keypad, starting empty, `parseAmountInput()` rules, a negative sign allowed
for credit cards) and **Save**. The result shows in place:

- "Matches. Saved." when the figures are equal.
- "The app shows €546.07, €3.20 less than the bank." followed by the two fix
  buttons (goal 2) when they are not.

After **Add the missing entry** is saved, the person comes back to the
account page and can check again. **Set the balance to €549.27** asks for
confirmation ("This changes the opening balance so the app shows the bank's
figure. Entries stay as they are."), then sends the balance-fix request
(see API), which sets the balance and records the matching check in one
database transaction.

**Accounts list:** the row's second line keeps "Last entry …" and adds the
check status after a dot, e.g. "Last entry today · Matched 2d ago". A flagged
row shows "Not checked for 9 days", or "Off by €3.20", in the `rise` token
colour. Colour never carries the meaning alone: the words say it.

All rules (status text, flag, difference, prefill amount and type, the
balance-fix target) are plain functions in `src/lib/` with Vitest tests, as
every screen rule is.

## Constraints

- The `prod` migration is run by Vlad before the merge
  (`scripts/migrate-prod.sh`), and must work with the old code. It only
  adds a table.
- `src/app/api/accounts/[id]/route.ts` and `src/lib/transactions/balance.ts`
  are capable-tier paths. The edit route changes only to call the shared
  opening-balance helper, and its tests must still pass unchanged. Work on
  both is written and reviewed on opus.
- **The balance fix and future-dated entries:** an account's `balance`
  includes entries dated later. The server's target is therefore the bank's
  figure plus their net effect, so the app's figure as of now equals the
  bank's. The transaction validator refuses dates past the server's clock
  (beyond a small tolerance), so only older or imported rows can be future
  entries. The case is rare, but it is built and tested.
- Money stays `Decimal` on the server and goes out through `toJsonMoney()`;
  dates and "days ago" use the phone's zone (`getRequestTimeZone()`).
- Tokens only, 44px targets, light and dark, as for the redesign.
- A security review: the PR adds API routes and a query (risk paths
  `src/app/api/**`, `src/lib/queries/**`, `prisma/**`).

## Left to the builder

- Exact wording and layout within the redesign's look.
- How many checks the account page shows and whether it pages.
- Whether recording a check takes the account's balance lock. It writes no
  balance, so a plain read is enough unless the review finds a race that
  matters.
- The migration's timestamp and the name of the checks script.

## My calls (for Vlad to check)

- The app's side leaves out entries dated after the check.
- A mismatch offers the two fixes above, and the balance fix records a new
  check that matches.
- The flag: the newest check is a mismatch, no match in the last 7 days, or
  never checked. The row shows the newest check's date, not the date a run
  of mismatches began.
- The balance fix is its own request on the checks route, not the account
  edit. That way setting the balance and recording the matching check happen
  in one database transaction, and the server works out the target. The
  edit's opening-balance calculation moves into a shared helper.
- The check form sits on the account page. The list row only shows the
  status, since the whole row is a link to that page.
- No CSV export of checks for now.
- The success test prints each account's last check.

## Amended 2026-12-13: a never-checked account is not flagged

Issue 217: on the Accounts list every row read a red "Not checked yet",
which reads as an alarm before anything has gone wrong. An account with no
check now shows "Not checked yet" in the neutral colour; the flag (red)
stays for a mismatch and for a match more than 7 days old. The account
page still offers the first check as its primary button. The flag rules
above that name "never checked" are superseded by this note.
