# Accounts belong to a household; the allowlist is an environment variable

Date: 2026-12-01. Decided by Vlad. Issue 5 of `docs/family-plan.md` (#40);
spec `docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`.

## Context

Every `FinancialAccount` and `Transaction` row is owned by one `userId`, and
every query filters on it. The family trial needs both partners to see and edit
the same accounts and transactions (decided 2026-11-11), and sign-in is open to
any Google account with a verified email.

## Options

Common to all three: accounts gain a `householdId`, `Transaction.userId` stays
and means "who logged it", the `signIn` callback refuses unlisted emails, and
existing rows move into one household created by the migration.

- **A `Household` table and an `AllowedEmail` table** linking emails to a
  household. Several households need no schema change; adding a person is a
  write to `prod` from Vlad's terminal.
- **A `Household` table and an `ALLOWED_EMAILS` variable in Vercel**, every
  listed email joining the one household. No database write to add someone;
  a changed list reaches production only with a redeploy.
- **No household**: every allowed user sees every row. Least code; a release
  would need a second data-shape migration, and a sign-in bug would expose
  everything.

## Decision

A `Household` table, `householdId` on `User` and `FinancialAccount`, and the
allowlist in `ALLOWED_EMAILS` (sensitive, per environment). An unset or empty
list lets nobody in. `getAuthSession()` checks the list on every request, so
removing an email signs that person out on their next request.

## Consequences

- Owner filters move from `userId` to `householdId` (transactions through their
  account). Deleting a member's `User` row would cascade to every transaction
  they logged, so member rows are never deleted until `Restrict` replaces the
  cascade. `FinancialAccount.userId` stays as "created by" until a later PR.
- The household's foreign keys are the part that is expensive to reverse.
  Moving the list into an `AllowedEmail` table later, for several households,
  is additive.
- `ALLOWED_EMAILS` must be set in Vercel before the household code deploys, or
  everyone is locked out.
- Nobody signs in again after the deploy: tokens from before it carry no
  `householdId`, and the `jwt` callback fills it in from the user's row.
