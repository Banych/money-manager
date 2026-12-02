# Session Log – 2026-12-01 (household migration and decimal money)

## Session Focus: issue 6, second PR

The one migration of issue 6 (#41) and the code decimal money needs, from the
household spec
(`docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`).
Household ownership (allowlist, `jwt` backfill, owner filters, author) comes in
later PRs; this one keeps filtering by `userId`. Written on the phone: no
database and no browser, so nothing here ran against `nonprod`.

## Issue 6 split (proposed and accepted 2026-12-01)

1. `Number()` on the raw `openingBalance` (#93, merged and deployed).
2. This PR: the migration, decimal money in code, the check script.
3. Allowlist at sign-in and revocation; security review.
4. Household ownership: `jwt` backfill, owner filters, row locks, author.
   Ends with `Closes #41`.
5. Later: rollout step 7 (`NOT NULL`, `Restrict`).

The decimal change cannot be split below ~45 files without a second `prod`
migration or a shim: once the schema says `Decimal`, `tsc` fails wherever
money is read until each place converts.

## What changed

- `prisma/schema.prisma` and
  `prisma/migrations/20261201173443_household_and_decimal_money/`. Household
  id `cu2agxpbni9x778g1knpdjepm`, name `Home`.
- `src/lib/money.ts`: `moneyToNumber`, `ZERO`, the recursive `toJsonMoney`
  and its `MoneyAsNumber<T>` type, `FinancialAccountJson`, `TransactionJson`.
- Server arithmetic in `Decimal`: `balance.ts`, `totals.ts`, the statistics
  route, the account `PUT` and the delete check (`isZero()`).
- Boundaries: every API route and every server page, modal and widget that
  passes money to a client; client components and hooks changed type names
  only.
- Validators: account balance within ±1,000,000,000; amounts at least 0.01.
- `src/lib/csv.ts`: a `Decimal` cell is written `toFixed(2)`, unguarded.
- `scripts/check-money-migration.cjs`, and its section in `docs/backups.md`.

## Calls made (reversible), and deviations from the spec

- The SQL came from `prisma migrate diff` between `master`'s and the branch's
  schema files, not `prisma migrate dev --create-only` against `nonprod`: no
  database connection, and no chance of `migrate dev` offering to reset a
  drifted `nonprod`. The reviewer re-ran the diff: same DDL as the file.
- The generated order would fail: `ADD COLUMN ... DEFAULT '<id>'` fills every
  existing account with the id at once, before any `Household` row exists, so
  the foreign key added later would reject them. The household row is
  inserted first.
- Check 3 sums `ROUND(amount::numeric, 2)` per row rather than rounding the
  float sum, so its text is identical before and after by construction.
  Check 2 (no digits below the cent) is what makes that equal to the stored
  sums.
- Amounts below 0.01 are rejected (400): rounding to cents would store them
  as 0.
- `roundToCents` stays in `balance.ts` (the spec left this open).
- One recursive `toJsonMoney` over a per-field `moneyToNumber`, so nested
  money cannot be missed at a boundary.

## Checks (branch `feat/household-decimal-migration`)

On `9a37bfd`, each run on its own:

- `yarn lint`: exit 0, 7 `no-console` warnings (as on `master`), 0 errors.
- `yarn format:check`, `yarn type-check`: exit 0.
- `yarn test`: 16 files, 202 tests passed, 0 failed.
- `yarn build`: exit 0.
- `node scripts/check-money-migration.cjs` exits 2 without a phase, and 1
  against an unreachable host.

Whole-branch `task-reviewer-capable` review: approved, no Critical or Important
findings. It swept every money read for a `Decimal` reaching a response or a
client prop and found none; lock order is unchanged. Two Minor findings: the
documented `diff` compared only the per-account lines, so changed row counts
would pass. The before-only check now runs after the compared block, and one
`sed` range covers counts, accounts and mismatches. The other, a redundant
`UPDATE` that states intent, was kept. It also noted no test covered the
statistics route; one was added.

## Still open

- On the PC, against `nonprod` (rollout steps 1–2), before the merge:
  - the check script `before`;
  - `yarn prisma migrate deploy`, which changes the schema under every
    worktree and preview;
  - the check script `after`, and the `diff` of the compared blocks;
  - `master`'s code against the new schema (rollout step 2);
  - this branch in the browser;
  - `prisma migrate diff --from-schema-datasource prisma/schema.prisma
--to-schema-datamodel prisma/schema.prisma` printing nothing (no drift).
- Not seen yet: whether `migrate deploy` runs the file as one transaction;
  whether the check script's SQL runs on both column types; whether real
  Prisma rows reach `toJsonMoney` as plain objects holding `Prisma.Decimal`.
- Then Vlad's steps 3–5 (`ALLOWED_EMAILS` waits for PR 3; backup; `prod`
  migration with the checks) and the merge.

## Nonprod run (2026-12-02, on the phone)

Rollout steps 1–2 against `nonprod`, from the main checkout at `7516d2f`
(the branch with `master` merged in, the allowlist included). The phone's
connection to `db.prisma.io` was slow and dropped repeatedly, so every
database command ran with `connect_timeout=30&pool_timeout=60` appended to
both URLs (exported over `.env`), and failed commands were retried.

- Check script `before`: exit 0. User 1, Account 1, FinancialAccount 0,
  Session 0, Transaction 0.
- `yarn prisma migrate deploy`: exit 0, applied
  `20261201173443_household_and_decimal_money`. Earlier attempts failed to
  connect (P1001) and applied nothing; the debug log showed the 8 older
  migrations only.
- Check script `after`: exit 0. 1 household, 0 users and 0 accounts outside
  it. The `diff` of the compared blocks printed nothing.
- `prisma migrate diff` (drift): "No difference detected."
  `migrate status`: exit 0, "Database schema is up to date!".
- `migrate status` exits **1** while a migration is pending (seen in this
  session; the saved output kept the text, not the exit code), so CLAUDE.md's
  `migrate status && migrate deploy` never deploys. CLAUDE.md now prompts
  for `deploy` instead; that zsh line was not run (no zsh on the phone).
- The check script needs `node --env-file=.env` locally: a plain `node`
  run reported `DATABASE_URL` not found.

Browser steps, run through the API with a session JWT minted from the local
`NEXTAUTH_SECRET` for the one allowlisted user (`next-auth.session-token`
cookie), against `yarn dev` on port 3000:

- **`master` (`bd40674`) on the new schema** (rollout step 2): account
  list, create with balance 100, income 50 → 150, edit to 60 → 160, expense
  20.50 → 139.50, delete the income → 79.50, `/dashboard` 200. One run passed
  7/7, the next 6/7. Failures, each passing on another run or on retry: in a
  first run (interrupted; its server log was overwritten on restart, so these
  were seen but not kept) P2024 (pool timeout) on the list and the dashboard
  and an unlogged 500 on the edit; in the kept runs P2028 (transaction
  timeout) twice on the balance reset at cleanup, and an unlogged 500 on
  deleting the income.
- **This branch**: the same sequence plus money as JSON numbers (account,
  list, transaction amount), `/accounts/[id]`, its edit page,
  `/transactions`, `/transactions/[id]` and its edit page (all 200), the
  account statistics (200), an amount of 0.004 → 400, an opening balance of
  1,000,000,001 → 400, and CSV export: a CREDIT_CARD account at −12.30 reads
  `-12.30` with no apostrophe, an expense reads `20.50`. Retry 1: 21/21.
  Retry 2: 19/21, the edit answered 500 and the next balance check was off by
  the 10 it did not add; the balance stayed consistent (150), so the failed
  edit wrote nothing. The first two runs failed at the first request
  ("Can't reach database server").
- Three 500s from `/api/transactions/[id]` left no log line (`master`'s edit
  and delete, this branch's edit): the route's `catch` logs nothing for an
  unexpected error. Cause inferred, not seen: Prisma's 5 s transaction limit,
  as the logged P2028s were (the branch's edit took 7.7 s). Parked.
- Every smoke account and transaction was deleted; 0 left.

Not seen: whether `migrate deploy` ran the file as one transaction. Seen
now: the check script's SQL runs on both column types, and real rows reach
`toJsonMoney` and come out as numbers.

Still open: Vlad's backup and the `prod` migration (rollout steps 4–5), then
the merge.

## Next: the `prod` migration (Vlad, in a terminal of his own)

Drafted 2026-12-02 after the nonprod run. Never run by an agent. The zsh
wrapping and the `deploy` prompt have not been run anywhere (no zsh on the
phone); every command inside them ran on `nonprod`.

1. **The branch**, in a worktree so the main checkout is untouched:

   ```sh
   git fetch origin
   git worktree add --detach .claude/worktrees/prod-migrate origin/feat/household-decimal-migration
   cd .claude/worktrees/prod-migrate && yarn install --frozen-lockfile
   ```

   No `.env` is needed: every command reads the URL typed in step 3.

2. **Backup.** Prisma console, `prod` → Backups: take one on demand if
   offered, and record whether the button exists in `docs/backups.md`
   ("Open"). Otherwise note the newest backup's time.
3. **Connection string** for `prod` in the console, then in zsh:

   ```sh
   ( setopt pipefail; read -rs 'U?prod URL: '; echo
     export DATABASE_URL=$U DIRECT_URL=$U
     node scripts/count-rows.cjs
     node scripts/check-money-migration.cjs before --users=1 | tee ~/mm-prod-before.txt || exit 1
     yarn prisma migrate status
     read -r 'ok?Type deploy to apply: '; [[ $ok == deploy ]] || exit 1
     yarn prisma migrate deploy && node scripts/check-money-migration.cjs after | tee ~/mm-prod-after.txt )
   ```

   Type `deploy` only when `lastTransactionUpdate` is older than the backup,
   `before` printed no `FAIL`, and `migrate status` lists exactly one
   pending migration, `20261201173443_household_and_decimal_money` (it exits
   1 for that; expected). Anything else: press Enter, nothing changes.

4. **Compare:**

   ```sh
   diff <(sed -n '/^== row counts/,/^== end compared/p' ~/mm-prod-before.txt) \
        <(sed -n '/^== row counts/,/^== end compared/p' ~/mm-prod-after.txt) && echo IDENTICAL
   ```

5. **Delete the connection string** in the console.

Stops: `before` failing on the user count (most likely the partner signed in
after the allowlist went live: they are listed, so 2 rows) or showing values
below the cent. Both need a decision before the deploy.

Then: record the outputs here, and merge PR #94 on Vlad's go-ahead (`master`'s
code already ran on the new schema on `nonprod`, so production stays usable
in between). Confirm Vercel's Production deployment of the merge commit.

## Prod run (2026-12-02, on the phone)

Run by Vlad in his own terminal with `~/mm-prod-migrate.sh` (outside the
repository: the steps above in bash, since the phone has no zsh; the URL read
hidden, refused when it equals `.env`'s; `connect_timeout=30&pool_timeout=60`
appended; every database step retried on a connection error only). From the
main checkout at `4ad6dc7`.

- Backup: the console offers no on-demand backup (recorded in
  `docs/backups.md`). Newest daily backup 2026-12-02 13:41 UTC;
  `lastTransactionUpdate` 2026-11-10T11:05:48Z, so the backup holds every
  row.
- Before: User 1, Account 1, FinancialAccount 1, Session 0, Transaction 1,
  8 migrations (last 2026-11-10). One account, balance 80.00 = opening
  100.00 − expense 20.00. No mismatches, nothing below the cent: all passed.
- `migrate status`: exactly one pending,
  `20261201173443_household_and_decimal_money`.
- First deploy attempt: **P1002**, "Timed out trying to acquire a postgres
  advisory lock (SELECT pg_advisory_lock(72707369)). Timeout: 10000ms."
  Nothing applied (the next run still counted 8 migrations). Cause unknown;
  on the next run the lock query showed nobody holding it.
- One run failed the `before` check with "Can't reach database server"
  (no check failed); the next needed two retries for the row counts.
- Deploy (third run, first try): applied. After: the same counts and the
  same account line, 1 household, 0 users and 0 accounts outside it, all
  passed. Compared blocks: IDENTICAL.
- Outputs on the phone: `~/mm-prod-before-20261202-170828.txt`,
  `~/mm-prod-after-20261202-170828.txt`.

Production now runs `master`'s code on the new schema (as `nonprod` did).
Next: merge PR #94 on Vlad's go-ahead, then confirm Vercel's Production
deployment of the merge commit.

## Merge and deployment (2026-12-02)

- PR #94 merged by auto-merge at 17:55 UTC as `c7c6bee`, after `quality`
  passed on the branch's last commit. GitHub Actions was in a major outage
  and webhooks degraded (githubstatus.com): the docs commit `428a356`
  started no CI run for 12 minutes, so the empty commit `cdebe53` was
  pushed; its run came only once Actions recovered.
- No Vercel deployment of `c7c6bee` 7 minutes after the merge (the newest
  production deployment was still `bd40674`), the same as PR 66's merge.
  Created through the Vercel connector's `create_deployment` once Vlad asked
  for it (auto mode had refused it before): READY, target production, about
  a minute later. CLAUDE.md records the pattern.
