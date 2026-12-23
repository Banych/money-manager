# Databases, migrations and sessions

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
app; a run renames rows still under the old `seed-*` ids. Where both
ids exist (an older checkout seeded after a newer one; nothing stops it,
and the next newer run tidies up), every entry in an old seed account moves
to its new one, then the old seed entries and accounts are deleted (an
account an old entry had been moved to is recomputed). A trip's link to a
deleted old seed entry is lost, and so is a bank check on an old seed
account (the delete path ran in tests only). It reads the
database from `.env` only, refuses an exported `DATABASE_URL`/`DIRECT_URL`
that differs, and refuses a string whose sha256 prefix is not in
`NONPROD_FINGERPRINTS` (`src/lib/seed/guard.ts`): after rotating the
`nonprod` string, add the prefix its message prints.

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

Never run `prisma migrate reset` against `prod`. Never run `prisma migrate dev`
or a schema-to-database diff on any database: they would drop the `lower(name)`
unique indexes, which exist only in the migrations' SQL
(`docs/code-map/shopping.md`). Draft a migration's SQL offline, from the old
schema file to the new one, with `prisma migrate diff
--from-schema-datamodel … --to-schema-datamodel … --script`.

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
