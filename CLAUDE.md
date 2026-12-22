# money-manager

Next.js App Router app (Next 15, yarn 1), NextAuth with Google only, Prisma on
Postgres. Background docs live in `docs/` (`architecture.md`, `auth.md`,
`folder-structure.md`; the last describes a planned layout, not the current
tree). Session logs are in `docs/progress/`, dated decision records in
`docs/decisions/`. Signed-in browser checks still owed are a checklist in
`docs/browser-checks.md`.

The checks are `yarn validate` (lint, Prettier, `tsc`), `yarn test` and
`yarn build`; `validate` chains `yarn lint`, `yarn format:check` and
`yarn type-check`, which run on their own in parallel. `yarn test` is Vitest (`vitest.config.mts`, tests in
`src/tests/**/*.test.ts`; Vitest loads `.tsx` since 2026-12-14 through
`oxc: { jsx: { runtime: 'automatic' } }` in `vitest.config.mts`, and a
component's markup renders with `renderToStaticMarkup` from
`react-dom/server`, as `src/tests/components/signin-states.test.ts`
does). Tests never touch a database:
`src/tests/setup.ts` points `DATABASE_URL` and `DIRECT_URL` at an unresolvable
host before anything loads (in case Prisma's generated client reads `.env` on
import, which would hand it `nonprod`, the database every preview shares: the
client generated here does carry `schemaEnvPath: "../../../.env"` in
`src/generated/prisma/index.js`, seen 2026-12-05, though a plain `node` script
using it did not read `.env`, 2026-12-02)
and mocks `@/lib/db` with a client that throws; a test of a helper that takes the client as a parameter passes its
own `vi.fn()` fake, as `src/tests/lib/transactions/balance.test.ts` does, and a
test of code that imports `db` directly (`src/lib/queries/`, API routes) needs
its own `vi.mock('@/lib/db', …)`, plus one of `@/lib/auth` for the session, as
`src/tests/api/accounts.route.test.ts` does. A route that writes inside
`db.$transaction` gets a `db` mock whose `$transaction` calls the callback with
a fake client, and the balance helpers mocked so the test can assert lock
order (`src/tests/api/transactions.id.route.test.ts`). CI
(`.github/workflows/code-quality.yml`, the job named `quality`, on pushes to
`master` and PRs into it, Node from `.nvmrc`: 22, matching Vercel's `22.x`) runs
the frozen install, `tsc`, lint, Prettier, the tests and `yarn build` (with
placeholder env values and no secrets; the build opens no database connection).
`quality` is a required check on `master`, with branches required to be up to
date (`gh pr update-branch <n>` for one that is behind). Waiting for it: `gh pr checks <n> --watch` can exit 0 while the
newest commit's `quality` run is still queued, listing only Vercel, and
`--required` answered "no required checks reported" (2026-12-01, PR 89); find
the run with `gh run list --branch <branch>` and `gh run watch <id>
--exit-status`, then check that `gh pr view <n> --json mergeStateStatus` says
`CLEAN`. `gh run watch` also exits 1 when GitHub's API answers 502 while it
fetches annotations, with the run still going (2026-12-02, PR 97); before
reading an exit 1 as a failed run, check `gh run view <id> --json
status,conclusion` and watch again. A push to a branch
without a PR runs no CI, and neither does retargeting a PR to `master`: push a
commit, or close and reopen it, to get a run. Stacked PRs (GitHub's stacks, a
preview; the shopping list went in as one, PRs 117–124 on 2026-12-04) behave
differently: `quality` ran on every PR in the stack, despite the workflow's
`branches: [master]` filter, and `gh pr merge` refuses them ("must be
merged using the asynchronous merge REST API"). Merge from the bottom, each
with `gh api -X PUT repos/Banych/money-manager/pulls/<n>/merge-async -H
'X-GitHub-Api-Version: 2026-03-10' -f merge_method=merge -f sha=<sha>`, where
`<sha>` is the PR's current `headRefOid`, read once its `quality` run on
that head is green. Then poll `…/merge-async/<uuid>` (same header) until
`merged`; it still makes a merge commit. GitHub then rebases the next PR
onto `master`, which pushes new commits, so `quality` runs again; wait for
`CLEAN` before merging that one. Only the commands with the header were run.
`gh` appends a "hint:" block to some output when stderr is merged in, which
breaks parsing it as JSON; send stderr to `/dev/null`. Vercel (project
`money-manager`) deploys a preview for each PR and comments on it.
Dependabot (`.github/dependabot.yml`) opens grouped npm minor and patch updates
weekly and GitHub Actions updates monthly, each held back by a cooldown after
release; npm majors are ignored there and done by hand. Security updates are a
repository setting (on since 2026-11-12) and skip the schedule, the cooldown
and that major ignore: the first run (2026-11-12, right after the config
merged, not on the Monday) opened zod 3 → 4 as a security update.
Bring a Dependabot PR that is behind up to date with an `@dependabot rebase`
comment, not `gh pr update-branch`: Dependabot stops rebasing a PR once someone
else pushes to it.
Every Dependabot PR edits `yarn.lock`, so with up-to-date branches required
each merge puts the rest behind: merge them one at a time, rebasing each
(about 5 minutes a PR with CI; 2026-12-05, 10 PRs). Read the title again
after a rebase: Dependabot re-resolves the version, and the setup-node PR
went from "4 to 7" to "4 to 6" (PR 63). A rebase can also close a PR that
fixes an alert as "no longer updatable" while its alert stays open (minimatch, PR 132):
deleting that entry from `yarn.lock` and running `yarn install` gave the
same lockfile change, and the alert closed on merge (PR 137).
Dependabot's PRs come from branches in this repository, so Vercel
builds their previews with the project's Preview variables: the `nonprod`
database and a non-production `NEXTAUTH_SECRET`, but production's Google
client (parked).
`.env` is git-ignored and there is no `.env.example`; the variables are listed
in `README.md`.

End-to-end tests (`e2e/`, Playwright 1.66.0, pinned exactly; it wants
chromium revision 1259, so run `yarn playwright install chromium` once on
each machine after a Playwright bump, the phone included, whose cache held
1248 for 1.64): `yarn seed:nonprod` if the seed kinds
may be missing, `yarn build`, then `yarn test:e2e`. It starts its own `next
start` on port 3100 (never one already running there) with the variables of
`.env` in the checkout, or of the file `E2E_ENV_FILE` names, and signs in by
a session cookie minted with that file's `NEXTAUTH_SECRET` for the first
`ALLOWED_EMAILS` user (or `E2E_USER_EMAIL`), read from the database with its
household (`e2e/global-setup.ts`; the cookie lasts two hours and is written
to the git-ignored `e2e/.auth/`). Before anything starts, `e2eSetup()`
(`e2e/support/target.ts`, tested in `src/tests/e2e/`) refuses a database
whose fingerprint the seed's guard does not know, another one exported, a
server address other than local http, no `NEXTAUTH_SECRET`, an empty
allowlist and a user the allowlist lacks; the mint refuses a user without a
household. One worker, a Pixel 7 viewport. The shopping test adds a seed kind
that is not on the list (a kind missing from the database would be created
and stay) with an `e2e <time>` note; after each test it deletes every row
whose note is `e2e <digits>`, alone or followed by more words, failing the
test when a delete fails. Two more tests tick a line on a long list, in rows
and in tiles, and check that the last line sits above the Finish trip bar
once scrolled to the end, and that a long note wraps. The date picker test
(`e2e/date-picker.spec.ts`) moves a three-day-old seed entry an hour earlier
through the time input, in `Europe/Warsaw` with the `tz` cookie preset (no
first-visit zone refresh mid-test), and puts the date back after. The accounts test (`e2e/accounts.spec.ts`, read-only, 390 px wide)
checks that each row's check status shows whole on one line under the name,
and that a never-checked account's status is neutral (skipped when every
account has a check).
`getByLabel` matches hidden elements too: on a reload right after a save, a
second copy of the form sat in a hidden `<div id="S:…">` for under 100 ms
(which refresh streamed it is not confirmed), and a strict locator fails at
once on two matches; filter it with `{ visible: true }` (`getByRole` skips
hidden elements already; seen 2026-12-12). First run
against `nonprod` on 2026-12-10, from the phone's main checkout: 9 passed in
30 s. Not in CI (no throwaway database yet: the parking lot's end-to-end row).

Local-database mode (spec
`docs/superpowers/specs/2026-12-14-e2e-local-database-design.md`), for a
cloud session with no `.env` and no `nonprod`: `yarn e2e:local-db`
(`scripts/e2e-local-db.cjs` over `src/lib/seed/local-db.ts`; `--reset`
drops the database first), `yarn build`, then `yarn test:e2e:local`
(`E2E_LOCAL_DB=1 E2E_ENV_FILE=.env.e2e-local playwright test`). The
script writes the git-ignored `.env.e2e-local` once (random role password
and `NEXTAUTH_SECRET`, `ALLOWED_EMAILS=smoke@example.invalid,partner@example.invalid`,
Google placeholders, `E2E_LOCAL_DB_PORT=5432`), mode 600 (refused when
looser or owned by another user), and never overwrites it; as root it runs `service postgresql
start`, waits up to 30 s for the cluster to answer, and creates role
`mm_e2e` and
database `money_manager_e2e` through the local socket as `postgres`
(elsewhere it expects them and prints the SQL, password left out; never
`sudo`), runs `prisma migrate deploy`, adds the two users to the `Home`
household the migrations create (smoke first: the seed's author and the
signed-in user; partner second) and runs the same seed as
`yarn seed:nonprod`. `E2E_LOCAL_DB` is read from the process environment
only (a file cannot opt itself in) and must be `1` or unset; with it,
`localDatabaseUrl()` (`src/lib/seed/guard.ts`) accepts only a
`postgres://` string whose host is exactly `localhost`, `127.0.0.1` or
`[::1]`, with no `host`/`hostaddr` parameter, on the file's
`E2E_LOCAL_DB_PORT` (5432 when unset; a port-less string counts as 5432),
and refuses a `nonprod` string; without it a loopback string fails the
fingerprint check. After connecting, the script and the suite's sign-in
refuse a server whose `inet_server_addr()` is not loopback (a proxy or a
tunnel over the network; one ending on the far machine's own loopback
still passes, which the port check narrows). The
production refusal (`VERCEL`, `NODE_ENV=production`) and the exported
`DATABASE_URL`/`DIRECT_URL` refusal hold in both modes; `yarn
seed:nonprod` is unchanged. The `overnight-money-manager` cloud image
carries `postgresql-16` 16.15 (Ubuntu 24.04) with cluster `16/main` down
at start, listening on loopback only once started, and Chromium revision
1243 under `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers` while Playwright
pins another (1.66.0 pins 1259): there run `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium
yarn test:e2e:local` (the config's `launchOptions`; 2026-12-14; on 1.65.2 and 1.66.0
with 1243, 26 of 27 passed, the one failure the parked month-tap flake,
2026-12-18). The
script's `E2E_LOCAL_DB=1 …` prefix needs a POSIX shell (not Windows
`cmd`).

Worktrees live inside the main checkout (`.claude/worktrees/`), so tools that
search parent folders find the main checkout's files. The pre-commit hook's
`lint-staged` commands start with `yarn` for this reason: without it,
lint-staged runs the main checkout's ESLint, and the `@rushstack/eslint-patch`
that `eslint-config-next` loads fails with "the calling module was not
recognized". Don't add `package.json` scripts named `eslint` or `prettier`:
`yarn` would run the script instead of the tool.

`.claude/worktrees/` is git- and Prettier-ignored (since 2026-12-07; before
that a `git add -A` in the main checkout committed a worktree as a gitlink,
2026-12-02). Staging paths by name stays the habit. A worktree made with
`git worktree add` has no `node_modules`: `yarn` scripts fail with
"command not found" until it gets a symlink, `ln -s ../../../node_modules
node_modules` from the worktree root (lint, tests and build then run). Run
`yarn build` and `yarn type-check` one after the other in a checkout, not
together: the build rewrites `.next/types`, which `tsconfig.json` includes,
and a concurrent `tsc` fails with TS6053 "file not found" (2026-12-02). Checks that something is _not_ in a page's HTML must run against `next
start`: under `yarn dev`, React's dev-only server debug data embeds the raw
query results (Prisma rows) in the HTML, filtered-out rows included (seen
2026-12-04 on the price comparison's tag filter). A `next start` after a
`yarn dev` fails ("routesManifest.dataRoutes is not iterable") until
`yarn build` runs again. Finishing a trip that logs an expense answered 500 under `yarn dev` (Turbopack), twice, with Prisma P2010 "syntax error at or near $1" from the row-to-line `UPDATE … FROM (VALUES …)` in `finishTrip()`; the same queued request then went through under `next start`, and the statement runs fine from a plain `node` script on `nonprod` (2026-12-09). Cause not confirmed (likely the dev bundle's own copy of the generated client, whose `Prisma.sql` fragments the `globalThis`-cached `db` does not recognise); check trip finishes against `next start`. To stop a local `next start`, `pkill -f next-server`: the process renames
itself, so a pattern on its command line misses it and the old server keeps
the port.

A worktree's generated Prisma client (`src/generated/prisma`, git-ignored) is
built when the worktree is installed and can lag the schema; `tsc` then fails on
fields the schema has. `yarn prisma generate` rebuilds it from
`prisma/schema.prisma` without connecting to the database.

**Two databases: `prod` and `nonprod`** (Prisma Postgres, project
`money-manager`, Frankfurt; since 2026-11-14). `prod` (named `dev` until that
day) backs only Vercel's Production environment. `nonprod` backs Preview,
Vercel's Development environment and local runs: the main checkout's `.env`
points at it, and worktrees link to that file. Vercel holds `DATABASE_URL` and
`DIRECT_URL` once per environment, six variables, all sensitive, so they
cannot be read back; locally both hold the same direct connection string.
Production's `DATABASE_URL` is the **pooled** string (host
`pooled.db.prisma.io`) and its `DIRECT_URL` the direct one (`db.prisma.io`),
since 2026-12-09: Starter allows 10 direct connections and keeps 5 for the
platform, and on 2026-12-06 production, still on the direct string, failed on `/shopping` with
P1001 and P2037 "too many connections" (`docs/decisions/2026-12-09-pooled-prod-connection.md`).
Preview and Development (`nonprod`) are still direct. Prisma's console lists
each database's connection strings with only their creation time; match one
to Vercel through the variable's "updated" time (`filter_project_envs` on the
Vercel connector, without `decrypt`). The `Prisma-Remote` plugin lists and
deletes them by ID (`list_prisma_postgres_connection_strings`,
`delete_prisma_postgres_connection_string`); a write to `prod` waits for an
approval in the console's agent page, which expires after 5 minutes (seen
2026-12-09). Its `create_prisma_postgres_connection_string` returns the
strings in its answer (its description says so; not run), which would put a
password in the conversation, so create strings in the console instead.

`nonprod` is shared by every worktree and every preview: a migration applied
there from one branch changes the schema under the others. Resetting it is
allowed but signs everyone out of it (see the token trap below); say so first.

`nonprod` is kept seeded: `yarn seed:nonprod` (`scripts/seed-nonprod.cjs`
over `src/lib/seed/`) writes three "(seed)" accounts with twelve
transactions over the last two months, twelve kinds, six list items
(`clientId` `seed:<key>`, one ticked by the second user) and two "(seed)"
recipes into the one household. Safe to re-run: it resets its own rows (a
list item a trip took is replaced; an account a seed entry was moved to is
recomputed) and touches nothing else. Its ids are cuid-shaped
(`cseedaccountcash`, `cseedtx01`), so seed entries can be edited in the
app; a run renames rows still under the old `seed-*` ids (tried on
`nonprod` 2026-12-07, then renamed back until this merges). Where both
ids exist (an older checkout seeded after a newer one; nothing stops it,
and the next newer run tidies up), every entry in an old seed account moves
to its new one, then the old seed entries and accounts are deleted (an
account an old entry had been moved to is recomputed). A trip's link to a
deleted old seed entry is lost, and so, once the balance check is merged,
is a bank check on an old seed account (the delete path ran in tests
only). It reads the
database from `.env` only, refuses an exported `DATABASE_URL`/`DIRECT_URL`
that differs, and refuses a string whose sha256 prefix is not in
`NONPROD_FINGERPRINTS` (`src/lib/seed/guard.ts`): after rotating the
`nonprod` string, add the prefix its message prints. First run 2026-12-05
from the phone (6 items and 2 recipes created; the second run created
none).

`yarn prisma migrate deploy` from a local run applies migrations to `nonprod`
only. The build runs no migrations, so a migration reaches production only
when Vlad runs it by hand, before merging the PR whose code needs it. Until
that deploy lands, the old code runs against the new schema, so the migration
must work with both (add columns and tables; drop or rename in a later PR).
The steps, in a terminal of Vlad's own:

1. Create a connection string for `prod` in the Prisma console.
2. From a checkout of the branch that holds the migration, run
   `scripts/migrate-prod.sh` and paste the **direct** string (host
   `db.prisma.io`, not `pooled.db.prisma.io`) at its hidden prompt (nothing
   reaches the shell history or a file; the script sets both variables to
   it). It strips what copying the console's env line adds (`DATABASE_URL=`,
   quotes), then refuses a string that is not `postgres://`, the pooled one
   (the 2026-12-10 `clientId` deploy went through the pooler and still
   applied), a known `nonprod` one by fingerprint (`NONPROD_FINGERPRINTS`,
   even without a `.env`), `.env`'s `DATABASE_URL` and `DIRECT_URL`, and
   uncommitted changes under `prisma/`; the rules are
   `checkConnectionString()` (`src/lib/migrate/connection-string.ts`). It runs the "before" checks, shows `migrate status`, and
   applies only when you type `deploy`, then runs `migrate status` and the
   "after" checks. A migration's checks are
   `scripts/migration-checks/<migration name>.cjs` (read-only, one
   transaction); the script runs those of the migrations the branch adds
   against `origin/master`, and says when one has none. `migrate status`
   exits 1 while a migration is pending (seen 2026-12-02 on `nonprod`) and
   when it cannot connect, so the prompt is the gate: both databases report
   the same host, so type `deploy` only when it lists the pending
   migrations you expect. Variables already set win over `.env` (checked
   2026-11-14). The household migration's checks predate this and are in
   `docs/backups.md`, "Checking the household migration". Tried against
   `nonprod` on 2026-12-05: the `.env` string refused, another spelling of
   it showed "up to date" and applied nothing on "no".
3. Delete that connection string in the Prisma console.

Never run `prisma migrate reset` or `prisma migrate dev` against `prod`.

The trial's success test is `scripts/success-test.sh` (hidden prompt, refuses
`.env`'s strings, one read-only transaction) over `scripts/success-test.cjs`
and `src/lib/trial/success-test.ts`; how to run it is in
`docs/family-plan.md`, milestone 2.

Backups are Prisma's own (Starter plan since 2026-11-15); there is no backup
job in the repository. `docs/backups.md` has the restore drill (passed
2026-11-15), `scripts/count-rows.cjs` for comparing a restored copy with
`prod`, `scripts/check-money-migration.cjs` for the household migration's
before and after checks (run locally as `node --env-file=.env …`: a plain
`node` run did not pick up `.env`, observed 2026-12-02), and the traps: the Prisma connector needs a console approval for every
write and SQL query, and its `execute_sql_query` answers "Database not found"
for these databases, so counts run locally.

Sessions are JWTs, decoded with `NEXTAUTH_SECRET` and trusted without a
database lookup. Production has its own secret; Preview, Development and the
local `.env` share another (both rotated 2026-11-14, after previews had held
production's: code in a preview build could have forged production sessions).
Switching the local `.env` to another database keeps the old cookie valid. After pointing `.env` at a different database, sign out and
back in: until then the user and household IDs in the token do not exist
there, so lists come back empty, creating an account fails with a 500 (Prisma
P2003 on `FinancialAccount_userId_fkey`, observed 2026-11-14, before
households; the household key would fail the same way, not seen) and other
writes answer 404. Preview deployments cannot
sign in at all (Google's redirect list has no preview URLs;
`docs/decisions/2026-11-14-preview-sign-in.md`).

## Goal and scope

The goal is weekly use by Vlad and their partner, not a first paying user
(decided 2026-11-11): `docs/family-plan.md` holds the decisions, the success
test and the milestones. The scope rule (the current family milestone, in that
plan's order; the question before any task is "does it block the family
trial?") is the `scope` line of `.claude/workflow.json`. Release is considered
only after the trial passes.

`docs/roadmap.md` and `docs/simplified-roadmap.md` are superseded and
overclaim: recipes, planned purchases, the goods database and analytics are
marked done but do not exist. `docs/data-models.md` and `architecture.md`
describe a household model that was never built; the household spec
(`docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`,
issue 5) replaces them; issue 6 builds it in several PRs. Its migration ran on
`nonprod` and `prod` on 2026-12-02 and merged with PR 94; the steps and both
runs are in `docs/progress/2026-12-01-household-migration-session.md`. Money is
`DECIMAL(14,2)`, and accounts and transactions belong to the household (one
row, `Home`): every owner filter reads `session.user.householdId`,
transactions through their account (`account: { householdId }`). `userId`
stays as an account's creator and a transaction's author.

## Code map

Paths are relative to the repository root.

**Auth and route protection**

- `src/lib/auth.ts`: `authConfig` (Google provider, reads `GOOGLE_CLIENT_*`;
  JWT sessions, with `PrismaAdapter` storing users and OAuth accounts) and
  `getAuthSession()`, the one session helper → `src/app/api/auth/[...nextauth]/route.ts`
  → sign-in page `src/app/auth/signin/page.tsx`. `getAuthSession()` returns
  `null` for a session without `user.id` or `user.householdId`, because owner
  filters use it and Prisma reads `householdId: undefined` as no filter, and
  for an email `ALLOWED_EMAILS` no longer lists (revocation on the next
  request).
- Household join: the `jwt` callback gives a token without a household one
  through `resolveHouseholdId()` (`src/lib/household.ts`): the user row's
  `householdId`, or an allowed row joins the only `Household` row; an unlisted
  row never joins. Until the client saves the token (on its next
  `/api/auth/session` fetch) each request repeats that user-row read, and a
  database error there makes next-auth clear the cookie (signed out).
- Allowlist: `isAllowedEmail()` (`src/lib/allowlist.ts`) reads
  `ALLOWED_EMAILS` on every call; unset or empty refuses everyone. The
  `signIn` callback refuses unlisted accounts before the adapter creates a
  row; `pages.error` is the sign-in page, which shows
  `signInErrorMessage()` (`src/lib/sign-in-error.ts`) for `?error=`.
- Client-side, the landing page's `AuthRedirect`
  (`src/components/auth-redirect.tsx`) sends a session with a `user` on to
  `/dashboard`, and the sign-in page sends it to the safe `callbackUrl`.
  Decide on `session?.user`, never on `status === 'authenticated'`: the
  `session` callback strips `user` from a revoked session, and
  `useSession()` still calls a user-less session "authenticated", so a status
  check loops between `/dashboard` and `/` (household spec, "Revocation").
- Redirect targets from user input go through `toSafeCallbackPath()`
  (`src/lib/callback-url.ts`), which keeps only same-origin paths; the sign-in
  page uses it for `callbackUrl`.
- Protection is per route, by decision, with no middleware
  (`docs/superpowers/specs/2026-11-10-auth-guards-design.md`): every
  `src/app/api/**/route.ts` calls `getAuthSession()` and returns 401 itself;
  server pages call it too. Signed out: `/accounts`, `/transactions`,
  `/transactions/[id]`, `/transfers/[id]/edit` and the edit pages and modals → `redirect('/auth/signin')`; `/dashboard` →
  `redirect('/')`; `/accounts/[id]` → `notFound()`; the full
  `/transactions/new` page → the sign-in page with a `callbackUrl` back to
  it (`signInReturningTo()`, `src/lib/callback-url.ts`), since the iPhone's
  "Add expense" shortcut opens it in Safari, signed out the first time;
  `/accounts/new` and the two modals have no check, their APIs 401.
  Home's page calls it once and passes data down.
- A middleware would have to live in `src/middleware.ts` (a root
  `middleware.ts` is never compiled with `src/app`); see `docs/auth.md`.
  next-auth is on 4.24.15, the version the middleware needed first.
- Sign-in states: `src/components/auth/signin-states.tsx` holds
  `GoogleLogo()` (the button's "G", `aria-hidden`), `SignInLoading()` (also
  the page's `Suspense` fallback) and `SignInRedirecting()`, whose text is
  a `role="status"` paragraph with the spinner hidden. The sign-in page
  (`src/app/auth/signin/page.tsx`) imports them; their test is
  `src/tests/components/signin-states.test.ts`, and component tests can
  live in `src/tests/components/`.

**Data**

- `prisma/schema.prisma` (`DATABASE_URL`, `DIRECT_URL`) → client generated by
  `postinstall` into `src/generated/prisma` (git-ignored) → `src/lib/db.ts`
  (`db`) → queries in `src/lib/queries/`, input schemas in
  `src/lib/validators/`. Account balances are recomputed from transactions in
  `src/lib/transactions/balance.ts`, called by both transaction route files:
  `balance = openingBalance + Σ income − Σ expense`, rounded to cents. Any
  write that derives one of the two columns from the transaction sums (the
  recompute, `PUT /api/accounts/[id]` with a balance) calls
  `lockAccountForBalanceWrite()` first, inside `db.$transaction`. The same
  `PUT` refuses a cash or prepaid account below zero only when its balance
  or type changes, checked on the row read under that lock; a rename leaves
  one that entries took negative alone. `DELETE
/api/accounts/[id]` checks the zero balance and deletes under
  `lockAccountForDelete()` (the account's transaction rows by id, then the
  account `FOR UPDATE`, in one `db.$transaction`): the old check-then-delete
  deadlocked with a concurrent edit on `nonprod` (40P01, 2026-12-07), and a
  create in flight now shows in the balance (409). Entry creates (`POST
/api/transactions`, a trip that logs its expense) take it before they
  insert, so a check made under it sees every entry.
- An account's currency is fixed once it has an entry: `PUT
/api/accounts/[id]` answers 409 to a different `currency` (the same one
  is accepted, so a rename saves), checked under the account lock against
  the row read there (`refusesCurrencyChange()`,
  `src/lib/account-currency.ts`). The edit pages read
  `getAccountForEdit()` (`src/lib/queries/accounts.ts`) and show the
  currency as fixed text then. The forms' list is `currencyOptions()`
  (PLN, UAH and RUB included; an account's unlisted currency first, so the select
  is never blank).
- Money (`src/lib/money.ts`): money columns are `DECIMAL(14,2)` and read as
  `Prisma.Decimal`; server arithmetic stays in `Decimal` (`.plus`,
  `.isZero()`; `Decimal + number` concatenates strings, and `tsc` does not
  catch a `Decimal` handed to `NextResponse.json` or a client prop). Anything
  that leaves the server goes through `toJsonMoney()` (or `moneyToNumber()`),
  so API bodies and client props carry numbers; client code types them as
  `FinancialAccountJson` and `TransactionJson`. Incoming amounts are rounded
  with `roundToCents()` before a write. A raw query's money column is wrapped
  in `new Prisma.Decimal(...)`, as `lockAccountForBalanceWrite()` does. CSV
  writes a `Decimal` cell as `12.30`.
- Balance check (spec `docs/superpowers/specs/2026-12-07-balance-check-design.md`):
  `AccountCheck` (migration `20261207120000_account_checks`, additive) keeps
  one row per comparison with the bank app: the bank's figure as typed, the
  app's figure then, the currency, who and when; a match is the two equal,
  worked out when read. `POST /api/accounts/[id]/checks` with
  `{ bankBalance }` records one; with `setBalance: true` it sets the
  account to the bank's figure and records the match, in one
  `db.$transaction` (`recordAccountCheck()`, `src/lib/queries/account-checks.ts`).
  The app's figure is always the server's: the balance read after
  `lockAccountForBalanceWrite()` less `futureNet()` (entries dated after
  now, which the bank cannot know). `openingBalanceFor()` (`balance.ts`)
  is pure and shared with `PUT /api/accounts/[id]`, whose tests mock
  `getAccountNetTransactions` by export, so a helper calling it from inside
  `balance.ts` would skip the mock. `GET` lists the newest 20 (404 for
  another household's account). Rules (status label, the 7-day flag, the
  missing-entry prefill, reading a typed figure with a minus) are
  `src/lib/accounts/balance-check.ts`; the block is
  `src/components/accounts/balance-check.tsx` on the account page, and each
  Accounts row shows `checkStatus()` from `getLatestChecks()`. "Add the
  missing entry" opens `/transactions/new?accountId=…&type=…&amount=…`
  (`parseAmountParam()`). The success test prints each account's last
  check.
- Transfers (spec `docs/superpowers/specs/2026-12-07-transfers-design.md`,
  plan `docs/superpowers/plans/2026-12-07-transfers.md`; split into A1, the
  table and the exclusions, then A2, the writes and routes): `Transfer`
  (migration `20261208120000_transfers`, additive) links an EXPENSE side
  (`outId`) and an INCOME side (`inId`), plain `Transaction` rows with
  category null; each key goes null when its entry is deleted, so the other
  side stays a side. "Is a side" is spelled only through
  `src/lib/transactions/transfer-side.ts` (`notTransferSide`,
  `isTransferSide`, `notTransferInSide`; no `db` import, the success test
  loads it through jiti). Household-wide figures leave sides out: a type
  or "No category" (`uncategorized`) filter in `transactionListWhere()` (so the week strip too), the household day totals (the pair
  appended last to `AND`, so `AND[0]` stays the list's where),
  `getTransactionTotals()`, `getCategoryTotals()`, Home's latest entries
  (`excludeTransfers`), the trip-attachable expenses; the habit count
  leaves out in sides only (one per transfer). An account's own figures and
  every balance path count them. List rows carry `transfer`
  (`toListTransfer()`). A new household-wide total needs the same condition.
- Transfer screens (plan Tasks 9 and 10): the "+" form's third button,
  Transfer, swaps in `CreateTransferForm` (`src/components/transfers/`):
  From and To (To leaves out From), the amount (its text shared with the
  entry form across switches), "Received (PLN)" only between two
  currencies, a note, the date, no category; it posts `/api/transfers`
  through `useCreateTransfer()`, and the toggle is disabled while that
  saves. Its rules are in `src/lib/transaction-entry.ts` (`EntryKind`,
  `parseEntryKind()`, `transferBody()`, `transferTargets()`,
  `receivedNeeded()`, `transferAddedMessage()`). The account page's "Move
  money" opens `/transactions/new?type=TRANSFER&from=<id>` (page and modal
  both read `from`). A side in
  a list is "To Savings" / "From Bank" / "From a deleted account"
  (`entryTitle()`), its note in place of the category (`entryDetail()`),
  and `EntryRow` gives it `TransferTile` and the neutral amount colour. Its
  details page (`/transactions/[id]`) returns early with `TransferDetails`
  (`src/components/transfers/`): both accounts and amounts, Edit transfer and
  Delete transfer (both sides, one confirm), no plain Edit or Delete. Both
  edit routes for a side (page and modal) redirect to
  `/transfers/[id]/edit` (plain page, `notFound()` for another household's),
  which edits the amount, the amount received only between two currencies,
  the date and the note; a half transfer edits the side left. The rules
  (`transferIdOf()`, `transferEditDraft()`, `transferEditBody()`,
  `transferErrorMessage()`) are `src/lib/transfers/view.ts`, which imports
  no `db`; mutations are `src/hooks/useTransfers.ts` (invalidate
  `transactionsKeys.all` and `accountsKeys.all`).
- Transfer writes: `POST /api/transfers` and `GET`/`PUT`/`DELETE
/api/transfers/[id]` over `createTransfer()`, `updateTransfer()`,
  `deleteTransfer()` (`src/lib/transfers/transfers.ts`, each its own
  `db.$transaction`; errors 404/400/409 through `transferErrorResponse()` in
  `src/lib/transfers/responses.ts`),
  reads `getTransfer()`/`TransferJson` (`src/lib/queries/transfers.ts`).
  Both accounts are locked under the session's household and their
  currencies read under the locks: one currency moves one amount, two need
  `receivedAmount`. Lock order on every transfer write: the side rows by id
  (`lockTransactionForWrite()`), then the `Transfer` row (`FOR UPDATE`,
  compared with the sides just locked: a side gone meanwhile is 409
  `TransferChanged`, the row gone 404), then the accounts by id. The account
  delete takes them the other way (entries, account, then `Transfer` rows
  through SetNull) and then deletes transfers left with no side; that is
  safe only because transfer writes hold the sides first, so never lock a
  `Transfer` row without its sides, and never link an existing entry as a
  side. A side answers 409 `{ error: 'TransferSide', transferId }` to `PUT`
  and `DELETE /api/transactions/[id]` (checked under the row lock) and
  cannot pay for a shopping trip. The transactions CSV carries a
  `transfer` column (the id both sides share).
- `PUT /api/transactions/[id]` edits and moves a transaction: a missing field
  keeps its value, `''` or `null` clears the description or category. A new
  `accountId` moves it only between the household's accounts of one currency
  (404 for a foreign account, 400 across currencies). Lock order on every
  transaction edit or delete: the transaction row first
  (`lockTransactionForWrite()`: `FOR UPDATE` by id alone, then an unlocked
  household check on its account, never a join; see its comment), then the
  accounts sorted by id; a move recomputes both accounts.
- Resent entries (spec `docs/superpowers/specs/2026-12-10-transaction-client-id-design.md`):
  `POST /api/transactions` takes an optional `clientId` (1–64 characters,
  `src/lib/validators/client-id.ts`, shared with shopping). An id its
  author already used is answered 200 with the stored entry and nothing is
  written; a race that loses the insert (P2002 on
  `Transaction_userId_clientId_key`) re-reads on `db` after the aborted
  transaction. Unique per author (`@@unique([userId, clientId])`; shopping's
  ids are per household). Migration `20261210120000_transaction_client_id`
  (additive), but Prisma names the column in every `Transaction` query
  without a `select` (lists, details, export, creates, a trip finish that
  logs its expense), so code from that branch on answers 500 there
  against a database without it:
  migrate `nonprod` before trusting a preview, and `prod` before merging.
- The author: a transaction's `userId` is who logged it, shown as
  `authorName()` (`src/lib/author.ts`: the first word of the name, else the
  email before the `@`) on the list item and the details page. Every query
  feeding them includes `user: authorSelect`, including `GET` and `PUT`
  `/api/transactions/[id]`, whose responses replace the cached details.
- Smoke checks start from the seed's rows (re-run `yarn seed:nonprod` to
  reset them) and delete only what they add.
- Smoke-test writes go through the API from a signed-in page:
  `POST /api/accounts` and `POST /api/transactions` take the bodies in
  `src/lib/validators/account.validator.ts` and `transaction.validator.ts`.
  `DELETE /api/accounts/[id]` answers 409 while the balance is not zero, so
  cleanup deletes the transfers (`DELETE /api/transfers/[id]`; a side answers
  409 `TransferSide` to the entry route), then the transactions, then `PUT`s `{ id, balance: 0 }`, then
  deletes the account. Without a browser (the phone), a session cookie
  minted with `encode` from `next-auth/jwt` and the local `NEXTAUTH_SECRET`
  (token fields as the `jwt` callback in `src/lib/auth.ts` sets them, for an
  allowlisted user; without `householdId` the callback looks it up on every
  request, which works but adds a query) works as `next-auth.session-token` against `yarn dev`, for
  API routes and server pages alike; an account's transactions for cleanup
  come from `GET /api/accounts/[id]/transactions`.
- Data export: `GET /api/export/accounts`, `GET /api/export/transactions`
  and `GET /api/export/purchases` (receipt lines, the price history). All
  three are linked from the profile menu
  (`src/components/profile/profile-dropdown.tsx`) and build CSV with
  `src/lib/csv.ts`: RFC 4180 quoting (`;` quoted too, for
  Excel in `;` locales), a UTF-8 BOM, and a leading `'` on text that starts
  with `=`, `+`, `-` or `@`. Add a column there when the schema gains a field
  the family would want back.

**Shopping** (spec `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`)

- Tables (migration `20261204120000_shopping_list`): `ProductCategory` →
  `ProductKind` → `Product` (brand, name, tags), `Shop`,
  `ShoppingListItem`, `ShoppingTrip` (one per expense), `PurchaseLine` (the
  price history). Every one carries `householdId`; the migration seeds nine
  categories per household.
- Names are unique case-insensitively through expression indexes on
  `lower(name)` that exist only in the migration's SQL (Prisma cannot express
  them; a schema-to-database diff or `migrate dev` would drop them). Names go
  through `normalizeName()` (`src/lib/shopping/names.ts`) before a write.
  A name matched with Prisma's `mode: 'insensitive'` (`equals`,
  `startsWith`) goes through `escapeLikePattern()` first: Prisma sends it
  to `ILIKE` unescaped, so `%`, `_` and `\` would act as wildcards (both
  checked on `nonprod`, 2026-12-04, Prisma 6.9; re-checked 2026-12-05 on 6.19.3). Re-check after a Prisma
  major upgrade: if it escaped them itself, or compared with `lower()`,
  escaped names would stop matching.
- Never recover from a unique violation (`isUniqueViolation()`, P2002)
  inside `db.$transaction`: Postgres refuses every later statement in that
  transaction. `findOrCreateKind()` (`src/lib/shopping/kinds.ts`) and the
  item create run on `db` and re-read after a P2002 (seen on `nonprod`: the
  `lower(name)` index reports as P2002).
- A quantity (`DECIMAL(12,3)`) is not money: it leaves the server through
  `toShoppingListItemJson()` (`src/lib/queries/shopping.ts`, with the shared
  `shoppingListItemInclude`), never `toJsonMoney()`, which rounds to cents.
- Routes: `/api/shopping/items` (GET the open list, POST an item; a known
  `clientId` answers 200 with the stored item; a typed `brand`/`name`
  finds or creates the kind's product), `/api/shopping/items/[id]`
  (PATCH `{ checked }`: a tick never replaces the partner's, untick clears
  only your own, 409 once a trip took the item; DELETE, 409 too for the
  partner's tick: it is in their basket),
  `/api/shopping/categories`, `/api/shopping/kinds?q=`. Their 500 is
  `internalError()` from `src/lib/shopping/errors.ts`.
- The page: `/shopping` (`src/app/shopping/page.tsx`) →
  `src/components/shopping/` (the page client, the add form with kind
  suggestions, `shopping-list-line.tsx`, `shopping-list-tile.tsx`,
  `shopping-hero.tsx`, `shopping-tabs.tsx`). The redesign's rules are
  `src/lib/shopping/shop-view.ts`: shop mode is on while you have a tick
  (`isShopMode()`); it shows the cobalt "N of M" block
  (`shoppingProgress()`, counted in lines), what is left by aisle, your
  basket and the partner's collapsed (`shopSections()`). Rows or tiles is
  kept per device under `money-manager:shopping-view` (`useListView()`);
  a tile only ticks, deleting stays in rows. Tabs: List, Recipes, Prices,
  Receipts (`/shopping/trips`, the trips waiting for prices), the same
  row on all four pages (`ShoppingTabs`, which takes `current` and a
  required `seed`); sub-pages (a recipe, a kind, a product, a receipt)
  have a back link instead. The row reads its counts itself
  (`useShoppingTabCounts()`, rules in `src/lib/shopping/tabs.ts`: the
  list's merged lines with the offline queue applied, as the list page
  counts them) through a plain `useQuery` on the shared keys, never
  `useShoppingList()`, whose 15 s poll would then run on Recipes and
  Prices too. Each tab page's server render reads the list and the
  pending trips and passes them with the user as `seed` (initial data,
  and the user the queue is applied for until the session loads), so the
  counts are in the first paint (since 2026-12-09; the redesign finish
  plan's "no props but `current`" no longer holds). Every shopping page's
  title, and the Accounts list's and Spending's, is `PageHeading`
  (`src/components/ui/page-heading.tsx`); section headings with the aisle
  dot are `AisleHeading` (list and Prices). The block
  scrolls away and a fixed thin bar replaces it below the top bar, whose
  height it measures through the `data-top-bar` attribute in
  `navigation.tsx` (without it the thin bar hides under the top bar).
  Entering or leaving shop mode scrolls by the block's height, so the list
  stays under the finger. Hooks and their 15 s refresh in
  `src/hooks/useShoppingList.ts`, fetch wrappers and `shoppingKeys` in
  `src/lib/shopping/client.ts`, grouping and quantity input in
  `src/lib/shopping/list-view.ts`. Only your own tick can be unticked
  (`canUntick()`): the partner's tick means it is in their basket.
- The merged line (recipes spec, flow 3): `groupShoppingList()` makes
  lines, not rows: the unticked rows of one kind together, ticked rows per
  person who ticked them, kinds matched by name in any case (a queued add
  carries a `local:` kind id). A line shows the total (`formatTotal()`
  over `sumQuantities()`), the dishes (`recipe` on
  `ShoppingListItemJson`) and the brand; ▾ lists `lineEntries()`. The
  line's whole text is its tick button (`lineTickTarget()`), named "Tick
  Milk" / "Untick Milk" (or "Milk, ticked by Anna", disabled, for the
  partner's) by `lineTickLabel()` with the text as its
  description; the end-to-end shopping test finds it by that name. Its
  small text is `lineMeta()` (`list-view.ts`): "added by Anna" only when
  the row's author (`addedById` on `ShoppingListItemJson`) is not you,
  "added 2 times" for a line of several rows; the line delete question is
  `deleteLineQuestion()` (`line-actions.ts`, "Remove Bananas from the list
  (added 2 times)?", Keep / a red Remove). A
  line tick or delete sends the list's own request once per row
  (`sendLineTicks()`, `deleteLineRows()` in
  `src/lib/shopping/line-actions.ts`, hooks `useSetLineChecked()`, scoped
  per kind name, and `useDeleteListLine()`); a tick retries each row
  itself (once after a 5xx, `retryShoppingChange`), since the mutation's
  own retry never sees a row's error; a line of two or more rows
  asks before deleting and has no Undo; one row keeps the delete with Undo.
- Trips (`src/lib/shopping/trips.ts`): `finishTrip()` logs the expense as
  `POST /api/transactions` does (category `Food & Groceries`, the balance
  recompute) or locks an existing one with `lockTransactionForWrite()`,
  then moves the finisher's own ticks onto the trip and makes one line
  per kind and product (`mergeTripRows()` in `src/lib/shopping/trip-lines.ts`,
  quantities summed within g/kg, ml/L or pcs by `sumQuantities()` in
  `src/lib/shopping/quantities.ts`), each row linked to its line through
  `purchaseLineId`, all in one `db.$transaction`; no tick → 409 and nothing
  is logged. `deleteLine()` and `undoTrip()` put back every linked row.
  The kind's "unspecified" product is inserted there with `createMany({
skipDuplicates: true })` (`ON CONFLICT DO NOTHING` does not abort the
  transaction; seen on `nonprod`). `undoTrip()` and every receipt-line
  write (`src/lib/shopping/lines.ts`) take `lockTripForWrite()` first.
  Undo keeps the expense (no column says whether the trip logged it).
- Receipts: `src/lib/queries/shopping-trips.ts` (`getTripReceipt()` with
  unit prices and the last unit price at another shop in the same
  currency, `getPendingTrips()`, `getAttachableExpenses()`: 2 days),
  `src/lib/shopping/prices.ts` (per kg, L or piece; totals in cents),
  `src/lib/shopping/receipt-form.ts`. Pages `/shopping/trips/[id]` and the
  finish dialog in `src/components/shopping/`; the dialog's rules (the
  account it starts on, from the "+" form's memory; the amount's
  currency; why Finish trip is disabled, offline included) are
  `src/lib/shopping/finish-trip.ts`, and a receipt line's delete asks
  first (`removeLineQuestion()`, `lineRemovedMessage()` in
  `receipt-form.ts`; the toast in `useDeleteLine()`); hooks in
  `src/hooks/useShoppingTrips.ts`. Routes under `/api/shopping/trips`,
  `/api/shopping/lines/[id]`, `/shops` (most recently used first: the
  finish dialog offers six before typing), `/products?kindId=`,
  `/expenses`; their errors go through `handleShoppingError()`. The
  receipt's "Not on the list" form picks kinds like the list's add form (a
  new one asks its category; `addLine` takes `categoryId`).
- Prices (spec flow 5): `/shopping/prices` (every kind by category, priced
  or not: kinds are browsed here, `getPriceIndex()`; kinds without a
  category under `OTHER_ITEMS_LABEL`, "Other items", as on the list),
  `/shopping/kinds/[id]` (its aisle dot from `kindAisle()`; ranked per
  currency and unit base, `?tag=` filter; below them every
  product, and the kind's category, set through
  `PATCH /api/shopping/kinds/[id]`) and `/shopping/products/[id]`
  (history, tags editor; `PATCH /api/shopping/products/[id]`), reading
  `src/lib/queries/shopping-prices.ts` over `rankLatestPrices()`
  (`src/lib/shopping/compare.ts`). The receipt's last price elsewhere is one
  raw `DISTINCT ON` query per receipt (one newest line per kind and unit
  base, no row cap). An expense that pays for a trip stays an expense: `PUT
/api/transactions/[id]` answers 400 to `type: 'INCOME'`.
- Without signal (`src/lib/shopping/offline-queue.ts`, `offline-sync.ts`,
  `queue-store.ts`, `src/hooks/useOfflineQueue.ts`): add, tick and a logged
  finish wait in `localStorage` (`money-manager:shopping-queue:<userId>`)
  when the browser is offline, the request gets no answer, or earlier
  changes still wait (so nothing overtakes them), and are sent in order on
  load, `online`, refocus and every 30 s by `ShoppingQueueSync` in the root
  layout (any signed-in page: the installed app opens on `/dashboard`). A queued add shows under the id
  `local:<clientId>`, in its kind's section (`previewCategory()` in
  `list-view.ts`: offline, the kind suggestions cannot load, so a
  same-named kind on the list gives it); a tick of it waits for the add's
  real id. A 5xx is
  retried, then given up after 5; a 4xx drops the change (a tick's 404/409
  quietly, a finish's kept as a failed draft). Covers a list opened before
  the signal dropped; opening the app with no signal is parked. Sign-out
  clears every user's queue (`queueStore.clearAll()`, memory included)
  once the sign-out request went through, after a confirm when changes
  still wait (`queueStore.waiting()`, a queue held only in memory
  included); a send in flight, in any tab, then saves nothing (the
  store's `generation()`, kept in storage too, changed; `stopped` in
  `flushQueue()`);
  the rules are `signOutAndClear()` (`src/lib/sign-out.ts`). next-auth's
  `signOut()` resolves even when it refused (CSRF token not verified,
  answered `{ url: '…/signout?csrf=true' }`), so `signOutRefused()` reads
  that answer as a failure and the queue stays.

**Recipes** (spec `docs/superpowers/specs/2026-12-04-recipes-design.md`)

- Tables (migration `20261205120000_recipes`): `Recipe` (household, name,
  servings, optional method) → `RecipeIngredient` (a kind, optional
  quantity and unit, note, position; one per kind). Recipe names are unique
  per household case-insensitively through `Recipe_householdId_name_ci_key`,
  an expression index in the migration's SQL only, like the shopping names.
- `ShoppingListItem` gained `recipeId` (the dish it was added for, cleared
  when the recipe is deleted) and `purchaseLineId` (the receipt line it
  went into, set by `finishTrip()` for every new trip; several rows can
  share one line). The old one-row link, `PurchaseLine.listItemId`, is
  dropped (`20261206120000_drop_purchase_line_list_item`).
- Writes in `src/lib/recipes/recipes.ts` (`createRecipe()`,
  `replaceRecipe()`, `deleteRecipe()`): the name check and kinds
  (`findOrCreateKind()`) run on `db` first, then one `db.$transaction`; a
  `P2002` that ends it is a 409. Every refusal the request itself can
  meet (a foreign kind, category or recipe, the same kind twice) is
  checked before the first kind is created (`findKindByName()` looks names
  up without creating), so it leaves no new kind behind. Still possible: a
  recipe deleted or a name taken mid-save, or two names Postgres folds
  alike and JavaScript's `toLowerCase()` does not (the check after the
  creates catches those, with the kind left). Reads in `src/lib/queries/recipes.ts`,
  input in `src/lib/validators/recipe.validator.ts`. Routes
  `/api/recipes` (GET, POST) and `/api/recipes/[id]` (GET, PUT with the
  whole recipe, DELETE → 204), errors through `handleShoppingError()`.
- Pages under `/shopping/recipes` (the Recipes tab of the shopping
  page): the list with a name filter, `/new`, `/[id]` (view, delete with a
  confirm) and `/[id]/edit`, server pages over `getRecipes()` /
  `getRecipe()`. Components in `src/components/recipes/` (the form and its
  ingredient row); every rule they apply (drafts, the request body, the
  same kind twice, blank rows, row moves, the filter) is a plain function in
  `src/lib/recipes/recipe-form.ts`, since Vitest has no DOM to run them in
  (markup alone can be checked with `renderToStaticMarkup` in a `.test.ts`,
  as `src/tests/components/signin-states.test.ts` does; interaction cannot:
  no Testing Library). The
  kind picker's rules are `pickKind()` (`src/lib/shopping/kind-pick.ts`),
  shared with the list's add form. Requests in `src/lib/recipes/client.ts`
  (no offline queue, no time limit), mutations in `src/hooks/useRecipes.ts`.
- Add to list (spec flow 2): `/shopping/recipes/[id]/add` (the "Add to
  list" button on the recipe page) → `src/components/recipes/add-to-list-client.tsx`;
  servings scaling, hand edits, ticks, whether a row shows its unit
  (`showsUnit()`: not while the amount is blank) and the body are plain functions in
  `src/lib/recipes/add-to-list-form.ts`. `POST /api/recipes/[id]/add-to-list`
  (`addRecipeToList()`, `src/lib/recipes/add-to-list.ts`) takes
  `{ items: [{ clientId, kindId, quantity?, unit? }] }` and writes the rows
  with `recipeId` in one `createMany`; `clientId`s the household already has
  are answered as stored (200, 201 when anything was added), and the screen
  makes them once, so a second tap adds nothing. Undo
  (`undoRecipeAdd()`) deletes each row through
  `DELETE /api/shopping/items/[id]`, so the partner's tick stays (409).

**Modals**

- Intercepting-route modals are parallel slots at the `src/app` root:
  `src/app/@newAccountModal/`, `src/app/@editAccountModal/`,
  `src/app/@newTransactionModal/`, `src/app/@editTransactionModal/` (see
  `docs/intercepting-routes.md`). Forms are in `src/components/accounts/` and
  `src/components/transactions/`; mutations in `src/hooks/useAccounts.ts` and
  `src/hooks/useTransactions.ts`. Each hook file also exports its React Query
  keys (`accountsKeys`, `transactionsKeys`). The client itself is
  `createQueryClient()` (`src/lib/query-client.ts`): `refetchOnWindowFocus:
'always'`, because the list hooks' 5-minute `staleTime` would otherwise
  hide a partner's entry on returning to the app. The category lists both forms offer
  are `DEFAULT_CATEGORIES` in `src/constants/categories.ts`.
- Confirms: an `AlertDialogAction` that closes its dialog runs its action
  through `confirmOnce()` (`src/lib/confirm-once.ts`), reset when the
  question opens, never when it closes. The button stays clickable while
  the dialog closes and `isPending` arrives a render late, so a quick
  second tap sent a second delete (issue 214, the receipt line). Dialogs
  that stay open while sending (`preventDefault`, `disabled={isPending}`)
  don't need it. A delete on a details page (entry, transfer, account) is
  the quiet `QUIET_DELETE_BUTTON` (`src/lib/quiet-delete.ts`: red text, no
  fill) below a gap; the red fill is the dialog's own action (Delete; the account's
  Confirm after its typed name), its cancel reads Keep, and an entry's question is `deleteEntryQuestion()`
  (`src/lib/transaction-view.ts`). `useInterceptedModal()` also hands out `setTitle`: the
  "+" form sets the dialog's title from its Expense / Income / Transfer
  toggle (`getTransactionPageTitle()`), and draws it itself as
  `FormPageHeader` on the full page. A modal's `description` is optional
  (without one the title is read aloud as the description). `DialogContent` caps its height at the screen
  (`100dvh` less a margin) and never scrolls itself: its body
  (`data-slot="dialog-body"`, laid out by `bodyClassName`; `className`
  sizes the box) scrolls, so the close button stays put (issue 222). The
  "+" modal's body is `overflow-hidden` too, its form scrolling inside;
  `e2e/dialog.spec.ts` checks both on a 500 px tall screen.

**Shell and dashboard**

- `src/app/layout.tsx` → `src/components/navigation.tsx` (no bar on
  `/auth/signin`; top links only when signed in and only from `md` up) →
  `src/components/profile/profile-dropdown.tsx` (the avatar menu: the user's
  name and email as a label, the CSV downloads, sign out; there is no profile
  page). Below `md`, `src/components/mobile-nav.tsx` is a bottom bar with four
  tabs (Home, Spending, Shopping, Report; Accounts is reached from Home's
  accounts widget) and a "+" to `/transactions/new` (the modal), with a
  spacer so pages end above it; the toaster sits above it on phones. The top
  bar from `md` up keeps all five links. Both read `MOBILE_TABS`,
  `DESKTOP_LINKS` and `isActivePath()` from `src/lib/nav.ts`.
- The look (UI redesign, issue 133, spec
  `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`, one PR per
  screen): tokens in `src/app/globals.css` (cobalt `primary`, grey
  `background`, plus `shopping`, `income` and `rise`), Archivo through
  `next/font` with its width axis (`font-stretch` works; defined once in
  `src/lib/fonts.ts`), tabular figures on
  `body`. The font's variable sits on `<html>` and its list ends in
  `system-ui, sans-serif`: its own fallback face is `local("Arial")`,
  which Android lacks, so the first paint fell back to a serif face
  (issue 220). The condensed display face is the `font-display` utility
  (`globals.css`: `font-stretch: 75%`, weight 800), never a hand-written
  `[font-stretch:75%]`; tailwind-merge reads it as a font family, so a
  `font-*` weight passed beside it stays. Category and aisle colours are `src/constants/colors.ts`, looked up
  with `categoryColor()` and `aisleColor()` (`src/lib/colors.ts`), with
  `readableTextOn()` for text on them. Dark mode follows the phone: the dark
  tokens sit under `@media (prefers-color-scheme: dark)`, the `dark:`
  variant is that media query, and `themeColor` is set per scheme in the
  root layout. Text in the primary colour is `text-link` (cobalt in light,
  `#8597FF` in dark, where cobalt on the dark card is 3.5:1); `text-primary`
  stays only on a white chip over the cobalt hero. The dialog scrims keep
  `bg-black/50` on purpose. Use tokens, never Tailwind palette colours, in
  new code; a colour that comes from data (a category, an aisle, an
  account) is an inline style with `readableTextOn()` for its text. To
  check a screen in dark, give Playwright's context `colorScheme: 'dark'`.
  Keyboard focus is a full-strength `ring-ring` (or `outline-ring`) with a
  2 px offset, never `ring-ring/50` (too faint: 2.56:1 light, 1.82:1
  dark); a borderless field that draws its own focus sets
  `focus-visible:ring-0 focus-visible:ring-offset-0`. `globals.css` cuts
  animations and transitions to an instant under
  `prefers-reduced-motion`, and a scripted scroll asks
  `scrollBehavior(browserPrefersReducedMotion())` (`src/lib/nav.ts`).
- The add-transaction form (`create-transaction-form.tsx`) is tuned for
  phones: the amount is a text input with `inputMode="decimal"` that starts
  empty (`parseAmountInput()` takes a comma too), type is a three-button
  toggle (Expense, Income, Transfer), and the last account and per-type category are remembered in
  `localStorage` (`src/lib/transaction-entry.ts`), read after mount. Form
  controls and list-row menus are 44px tall on phones. The edit form
  (`edit-transaction-form.tsx`) shares that amount input through
  `parseEditAmountInput()`, which refuses an empty field: the edit
  validator reads a missing amount as "keep it". After Save the full edit
  page replaces itself with the entry's page (`router.replace`); the modal
  goes back to the page under it. The success toast after an
  add is the form's (`transactionAddedMessage()`, the account's currency),
  handed to `useCreateTransaction({ saved })` so it shows even after the
  modal closed mid-send; the hook itself toasts no success.
- Every date field (the entry and transfer forms, new and edit, and
  Spending's From/To) is `DateTimePicker`
  (`src/components/ui/date-time-picker.tsx`): the day from a calendar
  popover (its button reads "14 Dec 2026", `dayLabel()`), the time from the phone's own `<input type="time">` beside it
  (issue 218: the old hour strip ran 23 to 0 with 36 px buttons). Both are
  shown and set in the `timeZone` prop, so server and browser render the
  same value; the rules are `src/lib/date-time-pick.ts` over `wallTime()`
  and `zonedInstant()` (`src/lib/time-zone.ts`; a wall time the clock
  skips moves forward past the jump). A typed time outside
  `minDate`/`maxDate`, or a cleared one, is refused and the input snaps
  back; a picked day whose time would cross a limit stops at the limit (the
  calendar hides only the days beyond it). Calendar days are 44 px
  (`--cell-size` in `calendar.tsx`, used only here). Two pickers on one
  screen get `timeLabel` (Spending's "From time" and "To time").
- Money entries without signal (spec
  `docs/superpowers/specs/2026-12-10-money-entry-queue-design.md`): a queue
  of their own, not the shopping one (`src/lib/transactions/entry-queue.ts`,
  `entry-sync.ts`, `entry-queue-store.ts`, `entry-client.ts`;
  `localStorage` key `money-manager:entry-queue:<userId>`). The form sends
  each submit with a `clientId` (`entryClientId()`: kept while the values
  are unchanged, so a retap after a 500 that saved is answered with the
  stored entry; fresh after any change, a save or a queue) and queues it
  under that id when offline, on no answer (`EntryNoAnswerError`: failed
  fetch or the 10 s limit) or a 502–504 (`formQueues()`); a 4xx or 500
  stays in the form. Storage refusing, or no session user id, keeps the
  entry in the form (`ENTRY_NOT_KEPT_MESSAGE`): no memory-only queue.
  `useCreateTransaction({ queue })` (the form only) hands an entry with no
  answer to the form's `keep()` (`keepEntry()`, toast and storage only)
  from the mutation's own `onError`: per-call callbacks are skipped once
  the form unmounts, so a modal closed mid-send would otherwise lose the
  entry without a word. A submit with the values of the entry just saved
  or queued, within 2 s (`isRepeatTap()`), is a double tap and dropped.
  The shopping page's "Log as expense" still toasts. `EntryQueueSync` (root layout) sends on mount,
  `online`, refocus and every 30 s, only when `getSession()` is the
  queue's user (resends are keyed by author); each waiting entry once a
  run, a 5xx counted without holding back the rest, given up on the fifth
  as "may have been saved" (Try again keeps the id), a 4xx as "not saved";
  both shown in its banner with Dismiss. Every write is a read-modify-write
  of storage, and an empty queue removes its key, so a send settling after
  a sign-out's clear writes nothing back. Sign-out counts and clears both
  queues (`waitingEntries()`, `clearEntryQueues()`). Waiting entries are
  not drawn into the lists (parked).
- Home is `/dashboard` (`src/app/dashboard/page.tsx`, the redesign's Home
  PR), a server page over `getCategoryTotals()` for this month,
  `getTransactionTotals()` for last month up to the same day,
  `getBalanceTotals()`, `getAllTransactions({ limit: 3 })` and
  `getShoppingCardRows()` (`src/lib/queries/shopping.ts`, summed by
  `summarizeShoppingCard()` in `src/lib/shopping/home-card.ts`). Components
  in `src/components/home/`; every rule (hero currency, comparison, bar,
  entry dates, refresh) is in `src/lib/home.ts`. The hero's currency is the
  one with the most expense entries this month, not the largest total
  (amounts in two currencies don't compare); `?currency=` switches it.
  `RefreshOnChange` re-renders Home after a saved change and on refocus:
  a change saved in the "+" modal needs a refresh on returning, since
  `router.back()` restores the Home rendered before it (seen 2026-12-06).
  The landing page (`src/app/page.tsx`, one sign-in button, a card per
  feature in `FEATURES`) and the
  sign-in page list only features that exist. Add a feature to them when it
  ships, not before.
- Spending is `/transactions` (the redesign's Spending PRs):
  `src/app/transactions/page.tsx` → `src/components/spending/` (the page
  client, `filter-chips.tsx` and `week-strip.tsx`).
  Entries are grouped by the day in the phone's zone; each day header is
  the whole day's total per currency from the server, never the rows
  loaded so far: `getAllTransactions({ timeZone })` and
  `GET /api/transactions` add `days` for the days a page touches (one
  unpaged read of those days under the list's own `where`, summed in
  `Decimal`). Every filter goes through `transactionListWhere()`
  (`src/lib/queries/transactions.ts`), shared by the page, the route and
  the day totals. The rules (day labels and groups, the total line, chips,
  URL params) are `src/lib/spending.ts`. The filters live in client state
  and reach the URL through `history.replaceState`, so a filter change
  fetches from the API without a server render. The row is
  `src/components/transactions/entry-row.tsx`, shared with Home's latest
  entries and the account page; the day sections are
  `src/components/transactions/day-groups.tsx`, the totals of loaded pages
  `mergeDayTotals()`. While a filter is set, a line above the days gives
  the whole filtered list's count and per-currency totals
  (`listTotalLine()`): page 1 of `getAllTransactions({ withTotals: true })`
  carries `totals` (`sumTotalsWhere()`, the helper
  `getTransactionTotals()` uses too), transfer sides left out household-wide
  as in the day totals; the page and `GET /api/transactions` ask for them
  only while a filter is set (`isFiltered()`), never for the account page
  (`accountId`). "Transfers left out" follows the count only when the
  filters show sides (no type, no "No category"). "No category" in the category picker is
  `uncategorized=1`: `category` null or `''`, transfer sides left out
  (a side has no category), winning over `category` if both arrive.
- The week strip on top of Spending: one week, Monday to Sunday in the
  phone's zone (`weekStart()`, `weekRange()` in `src/lib/time-zone.ts`),
  from `getWeekTotals()` (`src/lib/queries/transactions.ts`: one read of
  the week under `transactionListWhere()`, summed per day, currency and
  category in `Decimal`; income under the Income filter or an income-only
  category, else expenses: `weekStripType()`) via
  `GET /api/transactions/week?week=YYYY-MM-DD` (any day, read as its
  Monday) and `useWeekTotals()`. Its rules (label, bars, currency pick,
  swipe, the jump, the empty week) are `src/lib/spending-week.ts`. A week with
  nothing in the strip's currency shrinks to its header ("Nothing yet this
  week", or "Nothing spent" for a past one: `weekIsEmpty()`,
  `emptyWeekText()`), and a past day with nothing gets a baseline
  (`isEmptyPast`), unlike a day still to come. The week sits in
  `?week=` next to the filters, left out for this week. A swipe changes
  only the strip; tapping a day fetches list pages until its group
  (`id="day-YYYY-MM-DD"`) is loaded, then scrolls to it. Pointer-event
  swipes work with a mouse in Playwright (`page.mouse`). A page left open
  across Monday midnight asks the server for the new week (on refocus and
  every minute, once per server week) and moves a strip left on the old
  week (`followCurrentWeek()`).
- Time zone: the phone's zone decides days and months on new screens. The
  root layout's `TimeZoneSync` keeps a `tz` cookie on
  `Intl.DateTimeFormat().resolvedOptions().timeZone` (a first visit
  renders once more in it); server pages read it with
  `getRequestTimeZone()` (`src/lib/time-zone-server.ts`), which falls back
  to UTC. Month bounds are `zonedMonth()` and `sameDayLastMonth()`
  (`src/lib/time-zone.ts`, plain `Intl`: dayjs's `.tz().startOf()` keeps
  the starting offset across a clock change); a day is `localDay()` and
  `dayRange()`, which starts at the clock's jump where midnight is skipped
  (Havana 2026-03-08). A headless browser runs in the host's zone and
  `TimeZoneSync` rewrites the cookie to it: give Playwright's context a
  `timezoneId` to check another zone. The report's months are the
  phone's too (`parseMonth(param, now, zone)` over `monthRange()`). Dates a
  server page renders through a client component take the request's zone
  passed down as a prop (`transactionWhen()`, `DateTimePicker`'s
  `timeZone`, and in shopping `formatShort()` and `formatShortDateTime()`
  in `src/lib/date.ts`, which require it):
  without it the server prints in its own zone and the browser in the
  phone's, and React fails hydration with error 418 (seen 2026-12-06 on
  the three transaction pages).
- Installing: `src/app/manifest.ts` (standalone, starts at `/dashboard`;
  one Android long-press shortcut, "Add expense", to
  `/transactions/new?type=EXPENSE`; the iPhone's Shortcuts-app stand-in and
  why there is no widget are in `docs/phone-shortcuts.md`),
  icons drawn with `next/og` (`src/app/icon.tsx` → `/icon/192` and
  `/icon/512`, on first request and cached a year, unhashed;
  `src/app/apple-icon.tsx`, built ahead; the drawing is
  `src/lib/app-icon-image.tsx`), and `appleWebApp` and `themeColor` in the
  root layout (`APP_ICON_BACKGROUND`, the redesign's cobalt `#1F3BD9`, in
  light mode; the dark ground `#111318` in dark; the manifest's
  `background_color` is the ground `#F4F5F7`). The layout's metadata sets
  no `icons`: an `icons` object
  replaces the file-based icons and drops the apple-touch-icon link (seen
  2026-12-02 with `next start`). Vitest loads `.tsx` since 2026-12-14
  (`oxc.jsx.runtime: 'automatic'` in `vitest.config.mts`); `icon.tsx`'s
  shared values stayed in `src/lib/app-icon.ts` (`icon.tsx` itself was not
  tried: it imports `next/og`).
- Loading: `loading.tsx` on `/dashboard`, `/transactions`, `/reports`,
  `/transactions/[id]` and its `edit`, drawing the shapes in
  `src/components/loading/page-skeletons.tsx`; `/transactions/new` keeps
  its own. A child route without its own inherits Spending's. A link that
  changes only the search part (`?month=`, `?currency=`) shows none
  (reasoned from how Next.js keys `loading.tsx`; the old page stays on
  screen while the server renders, seen 2026-12-12 on slow 4G). Those
  links are `PendingLink` inside a `PendingRegion`
  (`src/components/pending-link.tsx`, over Next's `useLinkStatus()`): the
  tapped link pulses and the region (the report page, Home's hero) dims
  with `aria-busy` until the render lands (`e2e/loading-feedback.spec.ts`
  holds the render request back to check it). While the session loads,
  the top bar shows an avatar-sized blank, not "Loading..."
  (`topBarAccount()` in `src/lib/nav.ts`). The report's and the edit
  form's outlines are checked against their pages by
  `e2e/loading-shapes.spec.ts`, which catches an outline on a full load
  with JavaScript off (nothing swaps the streamed page in); a form field
  added or removed needs `ENTRY_FORM_CONTROLS` changed too.
- Tab titles: every full page sets a title of the form "Page - Money
  Manager" (`metadata`; `generateMetadata` on `/accounts/[id]`; the auth
  layout for sign-in), entries, recipes and receipts by kind, not by name;
  the root layout's bare "Money Manager" is the landing page's. The modal slots
  set none. `e2e/pages.spec.ts` checks the tabs' titles.
- Errors: `src/app/error.tsx` (below the root layout; "Try again" runs
  `router.refresh()` then `reset()`, so a server render is retried too) and
  `src/app/global-error.tsx` (the root layout itself failing; its own
  `<html>`, which carries the font variable too, or it renders in Tailwind's
  default stack; a 500 checked 2026-12-13 by making the layout throw on a
  cookie, on a dynamic page: `/` is prerendered). Both show only the error's digest, never its message.
- Money is shown with one formatter, `formatMoney(amount, currency)`
  (`src/lib/format-money.ts`): the symbol from `currencySymbols`
  (`src/constants/accounts.ts`, else the code), thousands separators, always
  two decimals. It takes a number, so a `Decimal` goes through
  `moneyToNumber()` first. A negative shows a true minus (U+2212, `MINUS`),
  never a hyphen; an amount signed by its direction (an entry, a day total,
  money in and out) goes through `formatSignedMoney(amount, currency,
'in' | 'out')`, never a `'-'` glued before `formatMoney()`. CSV does not
  use either.
- Accounts is `/accounts` (the redesign's Accounts PR), a server page over
  `getAccountsOverview()` (`src/lib/queries/accounts.ts`, three reads: the
  accounts, every entry since the first of 30 days, and each account's
  newest entry up to today) and `getBalanceTotals()`, grouped by currency.
  Each day's closing balance is worked back from the stored balance by
  `dailyBalances()` (`src/lib/transactions/daily-balances.ts`), so a
  future-dated entry is in the balance figure but not yet in the line.
  "Last entry" comes from the entries, never `lastActivity`: that column
  defaults to the account's creation and counts future-dated entries. The
  rules (colour from the id over `ACCOUNT_PALETTE`, the line's points, day
  ends in the phone's zone, the last-entry label) are
  `src/lib/accounts-view.ts`; the row is
  `src/components/accounts/account-row.tsx`. It mounts
  `RefreshOnChange page="/accounts"`, so an account added in the modal
  shows on return.
- The account page, `/accounts/[id]` (the redesign finish, PR B): a server
  page over `getAccountOverview()` (the list's three reads narrowed to one
  account) and `getAccountMonthTotals()` (this month in the phone's zone,
  money in and out, no percentage), then `AccountEntries`
  (`src/components/accounts/account-entries.tsx`): the account's entries by
  day through `GET /api/transactions?accountId=`, the household list with
  `accountId` in `transactionListWhere()` and in the cache key
  (`infiniteListKey()`, so it never shares an entry with Spending), and
  "Show more". It mounts `RefreshOnChange` with its own path.
- The transaction page, `/transactions/[id]`: server-only (no client
  component prints a date, so no hydration mismatch), the date through
  `transactionWhen()` (`src/lib/transaction-view.ts`) in the phone's zone,
  `RefreshOnChange` with its own path so an edit in the modal shows on
  return. Back links on detail pages are `BackLink`
  (`src/components/back-link.tsx`); with `back` it goes back only when
  `browserCanGoBack()` (`src/lib/nav.ts`: the Navigation API's
  `canGoBack`, which counts only this site's entries, else
  `history.length > 1`), else to its `href`. It takes no label: the
  server render and hydration name the place its `href` goes to
  (`backLinkPlace()`: "Spending", "Accounts"…, the top bar's names), and
  the browser switches it to "Back" right after when there is a page to go
  back to (`backLinkLabel()` through `useSyncExternalStore`; a reload or a
  tap from Home shows the place for about a frame). Forms' back arrow and
  Cancel, `BackButton` (`src/components/back-button.tsx`), go back only
  when `browserCanGoBack()`, else replace the page with `fallbackHref`
  (`/dashboard`): a form opened from a home-screen shortcut has no page
  behind it. The count of saved changes is
  `src/lib/change-count.ts`: `ChangeCounter` (root layout) adds every
  successful React Query mutation, on any page, and `flushShoppingQueue()`
  every change the offline queue sent (plain `fetch`es the mutation cache
  never sees; counted even when the run throws partway). A mutation that
  can answer "queued" says so in `meta.onlyQueued` (`onlyQueued` in
  `offline-queue.ts`), and such a success is not counted: the queue's
  send counts it; `RefreshOnChange` keeps, per page, the count it last showed
  (`pageIsStale()`), so a page `router.back()` restores after a change
  saved elsewhere renders again, and refreshes a page on screen through
  `onSavedChange()`.
- The monthly report, `/reports` (`src/app/reports/page.tsx`, the
  redesign's Report PR; `?month=YYYY-MM` in the phone's zone from
  `parseMonth()` in `src/lib/month.ts`, `?currency=`): one currency at a
  time (chips above the cobalt hero, the most expense entries first), the
  hero with month arrows, spending by category, income and what is left;
  expense categories ranked with their change against last time (the month
  in progress against last month by the same day, a past month against the
  whole month before; "new" when nothing then); income by category; the
  six-month trend (`src/components/reports/`). Rules in `src/lib/report.ts`.
  Every figure is `getCategoryTotals()` (a `groupBy` with the transaction
  list's `where` for those dates, summed in `Decimal` by
  `sumCategoryGroupsByCurrency()` in `src/lib/transactions/totals.ts`), run
  once per trend month plus once for the same-day comparison. Each
  category row, "No category" included (as `uncategorized=1`), links to
  `/transactions` with the same type, category, currency and dates
  (`reportListHref()`, `src/lib/report-link.ts`), so its total equals that
  list's total line. The list's `currency` filter (the account's)
  exists for these links only: `getAllTransactions()` and
  `GET /api/transactions` apply it; Spending shows it as a removable
  "EUR only" chip, with no control to set it.

**Config**

- `next.config.ts`: image hosts only, no `experimental` flags.
- `.github/dependabot.yml`: npm and GitHub Actions updates; Dependabot alerts
  and security updates are repository settings, not in the file.
- `eslint.config.mjs`: `FlatCompat` over `eslint:recommended`, Next's configs,
  `react` and `react-hooks`, then `eslint-config-prettier`. The installed
  `eslint-plugin-css`, `eslint-plugin-prettier` and
  `eslint-plugin-react-refresh` are not loaded, so a bump of one of them
  cannot change lint results.
- `package.json` `resolutions` forces Next's PostCSS to 8.5.32: every Next 15
  and Next 16.0–16.2 pin 8.4.31 exactly, which carries security alerts
  (2026-11-14). Next 16.3 is the first to pin a fixed one (8.5.23); drop the
  resolution only when moving to 16.3 or later.
- There is no `vercel.json`: Vercel's build settings live in the dashboard.
  Its Ignored Build Step skips any build whose diff since the last deployed
  commit touches only `*.md`, `docs/` and `.claude/` (`git diff --quiet
${VERCEL_GIT_PREVIOUS_SHA:-HEAD^} HEAD -- . ':(exclude)*.md' …`). So a
  Redeploy of the same commit is always cancelled (observed 2026-11-14); a
  new PR whose newest commit is docs-only gets no preview even when earlier
  commits change code (PR 87, 2026-12-01; probably no previous SHA on a new
  branch, so the step compares against `HEAD^`, unconfirmed), and a
  changed environment variable reaches production only with the next merge
  that touches other files, or a redeploy with that step cleared. The whole
  command, from a cancelled deployment's build log (2026-12-09):

  ```sh
  git diff --quiet ${VERCEL_GIT_PREVIOUS_SHA:-HEAD^} HEAD -- . ':(exclude)*.md' ':(exclude)docs' ':(exclude).claude' && exit 0; exit 1
  ```

  The Vercel connector's `get_project` does not return it;
  `list_deployment_events` on a cancelled deployment prints it. Done on
  2026-12-09 for the pooled-connection switch, on Vlad's request:
  `update_project` with `commandForIgnoringBuildStep: null`,
  `create_deployment` (`gitSource` GitHub, `repoId`, `ref: master`, the
  `sha`, `target: production`; READY in about 2 minutes), then
  `update_project` with the command again; the next docs-only push (this
  record's branch, `9cece0c`) was cancelled by the step, so it was back.

- Vercel's deployment protection is on: a preview URL and a production
  deployment's own URL answer every path (manifest and icons included) with a
  302 to Vercel's login; only the production domain,
  `money-manager-simple.vercel.app`, is public (both seen 2026-12-03). So
  phone checks that fetch without a Vercel login (installing the app) run on
  production. The connector's `list_deployments` takes `projectId:
'money-manager'` and `teamId: 'team_mFpn6Gwcjwn1noNUaWTwUBwb'`; each
  deployment carries `meta.githubCommitSha`.
- After merging into `master`, check that Vercel deployed the merge commit
  (`gh api "repos/Banych/money-manager/deployments?sha=<full sha>"`, or the
  Vercel connector's `list_deployments` with that `sha`; the GitHub list came
  back empty for PR 101's merge on 2026-12-02 while Vercel showed it deployed,
  so check an empty answer there with the connector). PR 66's merge
  (2026-12-02) answered `gh pr merge` with a 502 yet merged, and its push
  reached neither Vercel (no deployment at all, not even a cancelled one)
  nor Dependabot (the alert it fixed stayed open). The household
  migration's merge (PR 94, `c7c6bee`, by auto-merge) got no deployment either, 7 minutes on, while
  githubstatus.com showed Webhooks degraded and Actions in a major outage;
  the PR's own pushes had started no CI run until Actions recovered. Vercel's
  Git integration deploys on GitHub's push webhook (its documented
  behaviour, not checked here), so a dropped delivery is the likely
  cause of both (still not seen directly). Check githubstatus.com when a
  merge gets no deployment. Fixed both times with a production deployment of
  that commit through the connector's `create_deployment` (`gitSource`
  GitHub with the repository's numeric `repoId`, `ref: master`, the
  `sha`, `target: production`; READY about a minute later for PR 94).
  Claude Code's auto mode refused that call until Vlad explicitly asked
  for the deployment. A merge that
  touches only docs also gets no GitHub deployment (neither docs-only merge
  of 2026-12-02 had one, nor three docs-only branch commits), so the check
  means something only for a merge that changes code. After a merge that
  changes `package.json` or `yarn.lock`, GitHub's dependency graph
  (`gh api repos/Banych/money-manager/dependency-graph/sbom`) shows whether
  GitHub saw the push: it still listed `@tailwindcss/oxide` 4.1.8 after
  PR 66, and the tar alert PR 66 had fixed closed only with the next
  lockfile change (PR 97, 2026-12-02). Whether a docs-only push refreshes
  the graph is unknown.
