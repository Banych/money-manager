# Handover (2026-12-01): issue 6, run the household migration on nonprod, then prod and merge PR #94

Paste the prompt below into a new Claude Code session started in the
money-manager checkout on the CachyOS PC (`~/Documents/repos/money-manager`).

---

## The job

Issue 6 ("Shared household", #41) is split into PRs. The first (#93, `Number()`
on the raw `openingBalance`) is merged and deployed to production. The second,
**PR #94** (branch `feat/household-decimal-migration`), holds the one
migration (household tables, money as `DECIMAL(14,2)`), the decimal money code
and `scripts/check-money-migration.cjs`. It was written on the phone, with no
database and no browser, so **nothing in it has run against a database**.

This session runs it against `nonprod` (the spec's rollout steps 1–2), checks
the branch in the browser, then hands Vlad the `prod` steps. The merge of #94
waits for Vlad's go-ahead **and** for the `prod` migration: merged first, the
new code would read `numeric` columns that `prod` does not have.

## Read first

1. `CLAUDE.md`, all of it. Above all: the two databases and Vlad's manual
   `prod` migration steps; the Data block, including the new "Money" bullet;
   how to wait for CI and merge; the real target (port 3000).
2. The household spec
   (`docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`):
   "Migration", "Rollout (issue 6)" steps 1–6, "Checking the migration".
3. `docs/progress/2026-12-01-household-migration-session.md`: the issue 6
   split, the calls made and deviations from the spec, the checks, and
   "Still open", which is this session's list.
4. `scripts/check-money-migration.cjs`: its header has the commands.
5. `docs/backups.md`: "Checking the household migration" and "Open" (whether
   Starter takes a backup on demand).
6. Auto memory `local-env`: where `.env` lives, linking it into a worktree,
   its sha256 fingerprint for `nonprod` (`e29cb7b0d413`), the port-3000
   clash with bobrquiz.
7. `gh pr view 94`.

## What is established

- PR #94: `quality` passed on its head (`27cd500`, run 46709143730), merge
  state `CLEAN`. This handover adds one docs-only commit on top; it triggers a
  new run.
- On the phone, on `9a37bfd` plus the review fix: `yarn lint` exit 0 with 7
  `no-console` warnings (as on `master`), 0 errors; `yarn format:check` and
  `yarn type-check` exit 0; `yarn test` **17 files, 203 tests, 0 failed**;
  `yarn build` exit 0. A run with other counts means something changed.
- Whole-branch `task-reviewer-capable` review: approved. Its two Minor
  findings are fixed or kept on purpose (session log).
- The migration's DDL equals `prisma migrate diff` between `master`'s and the
  branch's schema files, plus the hand-written `INSERT`, `UPDATE`s and
  `USING ROUND(...)`. Household id `cu2agxpbni9x778g1knpdjepm`.
- The check script exits 2 without a phase and 1 against an unreachable host.

**Not seen yet** (this session observes them; write down what happens):

- whether the check script's SQL runs on `double precision` and on `numeric`;
- whether `migrate deploy` applies the file as one transaction;
- whether `master`'s `Float`-typed client works against `numeric` columns
  (rollout step 2);
- whether real Prisma rows reach `toJsonMoney` as plain objects with
  `Prisma.Decimal` values (the browser check shows it: amounts render, the
  network tab shows JSON numbers);
- **the exit code of `prisma migrate status` when a migration is pending.**
  `CLAUDE.md` chains `migrate status && migrate deploy`; if `status` exits
  non-zero with a pending migration, that chain never deploys. Run `status`
  on `nonprod` before the deploy and note its exit code; the `prod` command
  below is written not to depend on it.

Expected results:

| Run                           | Expected                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------- |
| `before` on `nonprod`         | exit 0; "below the cent" empty; no mismatches (any are reported, not fixed: stop and tell Vlad) |
| `after` on `nonprod`          | exit 0; one household; no user or account without one                                           |
| `diff` of the compared blocks | no output                                                                                       |
| drift check (below)           | no output                                                                                       |
| `yarn test` on the branch     | 17 files, 203 passed, 0 failed                                                                  |

## How to execute

**Stop at each point below and report what was run, its output and any
rulings made, then wait for Vlad's go-ahead.** This overrides any skill's
default of continuing.

1. **Set up** (no database writes). `git fetch`, then a worktree for the
   branch: `git worktree add .claude/worktrees/household-migration
feat/household-decimal-migration`, link `.env` into it as the `local-env`
   memory says, `yarn install` (which generates the client). Check that
   `.env` points at `nonprod` by its fingerprint, without printing it.
   Before touching another worktree, check `ListAgents` and its `git status`.
2. **`before` on `nonprod`**, from the branch's worktree:
   `node scripts/check-money-migration.cjs before > <scratchpad>/nonprod-before.txt`.
   Then `yarn prisma migrate status` and note its exit code.
   **Stop:** report, and say that the next step changes the schema under
   every worktree and preview that uses `nonprod`. Wait for the OK.
3. **Apply and check:** `yarn prisma migrate deploy`; `after` into
   `nonprod-after.txt`; the `diff` from the script's header; the drift check
   `yarn prisma migrate diff --from-schema-datasource prisma/schema.prisma
--to-schema-datamodel prisma/schema.prisma` (expected: no output, or
   Prisma's "no difference" line).
4. **Rollout step 2, `master`'s code against the new schema:** a worktree of
   `origin/master`, `.env` linked, `yarn install`, `yarn dev` on port 3000
   (check the port first). Signed in with Google: list accounts; create an
   account with balance 100; add an income of 50 (expect 150); edit it to 60
   (expect 160); add an expense of 20.50 (expect 139.50); delete the income
   (expect 79.50); open the dashboard. A wrong balance is the silent failure,
   an error page the loud one. If it fails, record it in a findings note and
   stop: the `prod` migration and the merge then have to happen back to back
   (spec, rollout step 2), and that is Vlad's call.
5. **The branch in the browser:** stop `master`'s server, `yarn dev` in the
   branch's worktree, and repeat step 4's sequence. Also: the account page and
   its chart, the edit modals, the transactions list, the CSV downloads (a
   negative balance reads `-12.30`, no apostrophe), an amount of 0.004 (400),
   a balance above 1,000,000,000 (400). In the network tab, money is a JSON
   number. Then delete the smoke-test transactions and accounts (`CLAUDE.md`,
   Data: delete the transactions, `PUT { id, balance: 0 }`, delete the
   account), and remove the `master` worktree.
   **Stop:** report steps 3–5 with their outputs.
6. **Docs:** append what was observed to
   `docs/progress/2026-12-01-household-migration-session.md` (a dated note,
   not a rewrite), including the `migrate status` exit code. Fix `CLAUDE.md`
   if a run contradicts it, the `status && deploy` chain in particular.
   Commit on the PR branch and push. Check each record path first with
   `node ~/.claude/workflows/workflow/hooks/check-record.mjs --root <repo> <path>`.
7. **Hand Vlad the `prod` steps** (his terminal; never run them yourself, and
   never `migrate reset` or `migrate dev` against `prod`):
   1. A backup: on demand if the console offers one (record the answer in
      `docs/backups.md`, "Open"), else a `pg_dump` with PostgreSQL 17 tools
      over the direct connection, or check that the newest backup is later
      than the last write.
   2. A connection string for `prod` in the Prisma console.
   3. In the branch's worktree, in zsh:
      ```
      ( setopt pipefail; read -rs 'U?prod URL: '; echo
        export DATABASE_URL=$U DIRECT_URL=$U
        node scripts/check-money-migration.cjs before --users=1 | tee ~/mm-prod-before.txt || exit 1
        yarn prisma migrate status
        read -q 'OK?Exactly one pending migration, 20261201173443_household_and_decimal_money. Deploy? [y/N] ' || exit 1; echo
        yarn prisma migrate deploy && node scripts/check-money-migration.cjs after | tee ~/mm-prod-after.txt )
      ```
      Then the `diff` from the script's header on the two files. Stop if
      `before` fails (more than one `User` row, values below the cent).
   4. Delete the connection string.
      Drafted on the phone and not run: check it on step 2's evidence before
      handing it over, and adjust it if `migrate status` behaves differently.
      **Stop** until Vlad reports the outputs.
8. **Merge** only on Vlad's go-ahead: bring the branch up to date if needed
   (`gh pr update-branch 94`), wait on the `quality` run itself (`gh run
list --branch feat/household-decimal-migration`, then `gh run watch <id>
--exit-status`), check `mergeStateStatus` is `CLEAN`, merge, and confirm
   Vercel's Production deployment of the merge commit. Then remove the
   branch's worktree.

Rules that bite here:

- The ship profile: stop per PR; anything outside issue 6 goes to
  `docs/parking-lot.md` (`workflow:parking-lot`), not into this PR.
- `balance.ts`, `src/app/api/transactions/**` and
  `src/app/api/accounts/[id]/route.ts` are capable-tier: any fix there is
  written in the main session on opus and reviewed by `task-reviewer-capable`.
- Re-check every count an agent reports; tamper check (`git status
--porcelain`, `git rev-parse HEAD`) around each read-only agent.
- Every PR text or comment is drafted and posted only as approved; no AI
  attribution.
- Never print `.env` values or the `prod` connection string; never run
  `sudo` or anything that asks for a password.
- zsh: no variable named `path`; brace a variable before a colon; quote words
  starting with `=`.

## What comes next

PR 3 of issue 6: the allowlist at sign-in (`ALLOWED_EMAILS`, fail closed) and
revocation on the next request, with a `security-reviewer` pass. Vlad sets
`ALLOWED_EMAILS` in Vercel (Production, Preview, Development) and in `.env`
before it merges. Then PR 4: household ownership (the `jwt` backfill, owner
filters by `householdId`, the two row locks, creates setting `householdId`,
the author on transactions), with `Closes #41`. Each starts with acceptance
criteria and a plan in chat, and waits for the OK.
