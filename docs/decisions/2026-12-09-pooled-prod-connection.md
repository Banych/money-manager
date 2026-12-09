# Production connects through Prisma's pooler

Date: 2026-12-09. Decided by Vlad during the family trial (Family M2).

## Context

On 2026-12-06 at 09:57 UTC, `/shopping` in production failed five times
within a second: four P1001 "Can't reach database server at
`db.prisma.io:5432`" and one P2037 "too many connections for role
`prisma_migration`" (Vercel runtime-errors summary, read 2026-12-09; the
only error group in 7 days). Production's `DATABASE_URL` was the direct
string. Prisma's docs (Vercel guide, read 2026-12-09) say Starter allows 10
direct connections, 5 of them kept for the platform, and that Vercel
functions should use the pooled string (host `pooled.db.prisma.io`) since
each instance opens its own connections.

## Options

Common to both: no code change; `prisma/schema.prisma` already reads
`DATABASE_URL` for the app and `DIRECT_URL` for the CLI.

- **Keep the direct string.** Each function instance opens its own
  connections, so two people on the app at once can likely use up the 5
  (not measured); each such moment is a page of errors during the trial.
- **Pooled string for the app, direct for `DIRECT_URL`.** Migrations keep
  the direct string. Prisma's docs say pooled connections suit neither
  session state (`LISTEN`/`NOTIFY`, temporary tables) nor queries past 10
  minutes; `src` uses no `LISTEN`, `NOTIFY` or temporary table (grep,
  2026-12-09).

## Decision

Pooled for production's `DATABASE_URL`, direct for its `DIRECT_URL`, from
a new connection string created on 2026-12-09 (16:02 UTC). Deployed as
`dpl_J5RLyGYQ1w3qSVagHJJwDr91QYQv` (commit `457298f`, READY); Home and the
shopping list loaded for Vlad, and the runtime-errors summary showed none
in the following two hours. The old strings were deleted: two from
2026-11-14 that production had used, and four that migrations on 2026-12-04
to 12-06 had left behind (step 3 of the migration procedure skipped). Preview and Development (`nonprod`) stay direct for now.

## Revisit when

Production shows P2037 or P1001 again, or Preview needs the same change
(two people testing a preview at once).
