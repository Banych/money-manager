# money-manager

Next.js App Router app (Next 15, yarn 1), NextAuth with Google only, Prisma on
Postgres. Background docs live in `docs/` (`architecture.md`, `auth.md`,
`folder-structure.md`; the last describes a planned layout, not the current
tree, and `architecture.md` an older plan: see "Goal and scope"). Session
logs are in `docs/progress/`, dated decision records in
`docs/decisions/`. Signed-in browser checks still owed are a checklist in
`docs/browser-checks.md`.

The checks are `yarn validate` (lint, Prettier, `tsc`), `yarn test` and
`yarn build`; `validate` chains `yarn lint`, `yarn format:check` and
`yarn type-check`, which run on their own in parallel. `.env` is git-ignored
and there is no `.env.example`; the variables are listed in `README.md`.

## Read before you start

This file holds what every task needs. The detail is in the files below; read
the ones that match the work before planning or editing.

| Work that touches                                                                                                                                                                                                          | Read first                                                     |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Sign-in, sessions, the allowlist, a new page or API route                                                                                                                                                                  | `docs/code-map/auth.md`; for sessions also `docs/databases.md` |
| Money, accounts, balance checks, transactions, transfers (their screens too), CSV export, smoke-test writes through the API                                                                                                | `docs/code-map/data.md`                                        |
| The shopping list, trips, receipts, prices, the shopping offline queue                                                                                                                                                     | `docs/code-map/shopping.md`                                    |
| Recipes, adding a recipe to the list                                                                                                                                                                                       | `docs/code-map/recipes.md`                                     |
| Any screen, form, modal, colour or loading state; the entry offline queue; queries and totals for Home, Spending and the report; time zones; mutations and refresh; navigation, tab titles, error pages, the installed app | `docs/code-map/ui.md`                                          |
| Writing a test, running the end-to-end tests                                                                                                                                                                               | `docs/testing.md`                                              |
| A migration, seeding, `.env`, the success test, backups                                                                                                                                                                    | `docs/databases.md`                                            |
| A PR, a merge, CI, Dependabot, Vercel, ESLint or Next config                                                                                                                                                               | `docs/ci-and-deploy.md`                                        |

Keep it that way: a new fact about the app goes into the matching file, and
only a rule that every task needs goes here. Older specs, plans, decision
records and session logs that cite a `CLAUDE.md` section (Data, Shopping,
Config, "Two databases") mean these files.

## Rules that hold everywhere

- **Household filter:** every owner filter reads `session.user.householdId`,
  transactions through their account. Every API route calls
  `getAuthSession()` and answers 401 itself, and server pages that show data
  check too; there is no middleware, by decision.
- **Money** is `Prisma.Decimal` on the server and leaves it only through
  `toJsonMoney()` or `moneyToNumber()`; `tsc` does not catch a `Decimal`
  handed to a client. (CSV export writes the `Decimal` itself.) On screen it
  goes through `formatMoney()` or `formatSignedMoney()`.
- **Transfers:** a new household-wide total leaves transfer sides out
  (`src/lib/transactions/transfer-side.ts`); an account's own figures count
  them.
- **Locks:** transaction rows by id, then the `Transfer` row, then accounts by
  id. A balance write calls `lockAccountForBalanceWrite()` before it reads the
  sums, after any transaction rows it locks, inside `db.$transaction`; a create
  locks the account before it inserts. Deleting an account has its own order
  (`docs/code-map/data.md`).
- **Unique violations (P2002)** are never recovered from inside
  `db.$transaction`: Postgres refuses every later statement in it.
- **Dates** a server page renders through a client component take the request's
  time zone as a prop, or hydration fails.
- **Colours** are the tokens in `src/app/globals.css`, never Tailwind palette
  colours; one that comes from data (a category, an account) is an inline
  style with `readableTextOn()` for its text.
- **Unit tests** (`yarn test`) never touch a database: `src/tests/setup.ts`
  blocks it. `yarn test:e2e` does: it adds and deletes rows in `.env`'s
  database, `nonprod`.
- **Two databases:** `.env`, local runs and previews use `nonprod`, which every
  worktree and preview shares, so a migration there changes the schema under
  the others. `prod` is migrated only by Vlad, by hand
  (`scripts/migrate-prod.sh`), before the PR that needs it merges; the old
  code must work with the new schema. Never run `prisma migrate dev` or a
  schema-to-database diff on any database: they would drop the `lower(name)`
  indexes that exist only in migration SQL. Never run `prisma migrate reset`
  against `prod`. Resetting `nonprod` signs everyone out of it: say so first.
- **Merging** needs a green `quality` run on the newest commit, with the branch
  up to date. After merging a code change, check that Vercel deployed it. A
  manual production deployment needs Vlad's explicit request.

## Worktrees and local runs

Worktrees live inside the main checkout (`.claude/worktrees/`), so tools that
search parent folders find the main checkout's files. The pre-commit hook's
`lint-staged` commands start with `yarn` for this reason: without it,
lint-staged runs the main checkout's ESLint, and the `@rushstack/eslint-patch`
that `eslint-config-next` loads fails with "the calling module was not
recognized". Don't add `package.json` scripts named `eslint` or `prettier`:
`yarn` would run the script instead of the tool.

`.claude/worktrees/` is git- and Prettier-ignored. Stage paths by name.
A worktree made with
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

## Goal and scope

The goal is weekly use by Vlad and their partner, not a first paying user
(decided 2026-11-11): `docs/family-plan.md` holds the decisions, the success
test and the milestones. The scope rule (the current family milestone, in that
plan's order; the question before any task is "does it block the family
trial?") is the `scope` line of `.claude/workflow.json`. Release is considered
only after the trial passes.

`docs/roadmap.md` and `docs/simplified-roadmap.md` are superseded and
overclaim: what they mark done is not a record of what was built. The
shopping list, recipes, price history and monthly report that exist are in
`docs/code-map/`. `docs/data-models.md` and `architecture.md`
describe a household model that was never built; the household spec
(`docs/superpowers/specs/2026-12-01-household-and-decimal-money-design.md`,
issue 5) replaces them and is built. Its migration ran on
`nonprod` and `prod` on 2026-12-02 and merged with PR 94; the steps and both
runs are in `docs/progress/2026-12-01-household-migration-session.md`. Money is
`DECIMAL(14,2)`, and accounts and transactions belong to the household (one
row, `Home`): every owner filter reads `session.user.householdId`,
transactions through their account (`account: { householdId }`). `userId`
stays as an account's creator and a transaction's author.
