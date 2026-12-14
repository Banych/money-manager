# End-to-end suite on a local database

2026-12-14. Status: approved with three changes (see the last section).

## Why

`yarn test:e2e` runs only against `nonprod`: `e2eSetup()`
(`e2e/support/target.ts`) accepts a database only through the seed's guard,
`nonprodUrl()` (`src/lib/seed/guard.ts`), which wants a known `nonprod`
fingerprint. A Claude Code cloud session has no `.env` and no way to reach
`nonprod`, so the suite cannot run there, and PR 244's changed screens went
untested. The cloud image already carries PostgreSQL 16 (below), so the
suite can run against a throwaway database on the same machine.

## What all modes keep

- The server address check: `next start` on local http only.
- The production refusal: `VERCEL` set or `NODE_ENV=production` → refused.
- An exported `DATABASE_URL` or `DIRECT_URL` that differs from the env
  file's → refused (Prisma would prefer it).
- The env file holds one database string (`DIRECT_URL` absent or equal).
- `NEXTAUTH_SECRET` present, `ALLOWED_EMAILS` not empty, `E2E_USER_EMAIL`
  in it.

## The opt-in

`E2E_LOCAL_DB=1`, read from the **process environment only**. A value in
the env file is ignored: a file must not opt itself in.

| `E2E_LOCAL_DB` | Database accepted                                            |
| -------------- | ------------------------------------------------------------ |
| unset or `''`  | a known `nonprod` fingerprint, as now (unchanged)            |
| `1`            | a loopback string only (rules below)                         |
| anything else  | refused ("must be 1 or unset"), so `true` or `0` never guess |

Flag off, a loopback string is refused by the fingerprint check, as it is
today. Flag on, a `nonprod` string is refused by the loopback check.

### Loopback rules (`localDatabaseUrl()`, new, in `guard.ts`)

Accepted only when all hold:

1. It parses as a URL (`new URL`); unparsable or empty → refused.
2. Protocol `postgres:` or `postgresql:`.
3. Host exactly `localhost`, `127.0.0.1` or `[::1]` (the URL parser's
   spelling of `::1`). Anything else, including `127.0.0.2`,
   `localhost.example.com`, a host list (`a,b`) and an empty host, →
   refused.
4. No `host` or `hostaddr` query parameter: libpq and Prisma read a
   `host=` parameter as a socket path or another host, which would bypass
   rule 3.

It answers the string with the same timeout parameters `nonprodUrl()`
adds. `nonprodUrl()` itself does not change, so `yarn seed:nonprod` keeps
refusing everything but `nonprod`.

## The local env file

`.env.e2e-local` in the checkout (git- and Prettier-ignored by the
existing `.env*` rules), written by the setup script on first run only and
never overwritten:

- `DATABASE_URL` and `DIRECT_URL`: `postgresql://mm_e2e:<random>@127.0.0.1:5432/money_manager_e2e`
- `NEXTAUTH_SECRET`: 32 random bytes generated on the spot, never the real
  one.
- `NEXTAUTH_URL=http://localhost:3100`
- `ALLOWED_EMAILS=smoke@example.invalid,partner@example.invalid`
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`: placeholders, as CI's
  build uses (no Google sign-in happens).

The role's password is random too; it only reaches a loopback database.

## The setup script: `yarn e2e:local-db`

`scripts/e2e-local-db.sh` (shell, for the cluster and roles) then
`scripts/e2e-local-db.cjs` (node, for everything that writes through
Prisma):

1. Refuses unless run as root (cloud) — it needs `runuser -u postgres` to
   create the role and database. On another machine it prints the SQL to
   run by hand and stops; it never calls `sudo`.
2. Starts the cluster if it is down (`service postgresql start`).
3. Writes `.env.e2e-local` if missing.
4. Creates the role `mm_e2e` (or resets its password to the file's) and
   the database `money_manager_e2e` owned by it, through the local socket
   (peer auth, so the cluster on this machine only). `--reset` drops and
   recreates the database first.
5. The node part reads the file's string through `localDatabaseUrl()`
   (refuses anything not loopback, even if the file was edited), then runs
   `prisma migrate deploy` with `DATABASE_URL` and `DIRECT_URL` set to it
   in the child's environment (set variables win over a `.env` Prisma
   might find, checked 2026-11-14).
6. Upserts `smoke@example.invalid` then `partner@example.invalid` into the
   one household the household migration creates (`Home`; the shopping
   migration gave it its nine categories), in that order, so the seed's
   first user is the one the suite signs in as and the second is the
   partner.
7. Runs `seedNonprod()` on it, the same rows `yarn seed:nonprod` writes.

Then: `yarn build`, and `yarn test:e2e:local` =
`E2E_LOCAL_DB=1 E2E_ENV_FILE=.env.e2e-local playwright test`.

## PostgreSQL in the cloud environment

Seen 2026-12-14 in `overnight-money-manager`: Ubuntu 24.04.5, package
`postgresql-16` 16.15-0ubuntu0.24.04.1 already installed, cluster `16/main`
on port 5432 present but down; `service postgresql start` brings it up,
listening on loopback only (`listen_addresses` default), scram auth on
127.0.0.1 and ::1. Setup-script lines (to be confirmed by a run):

```sh
service postgresql start
if [ -d money-manager ]; then (cd money-manager && yarn e2e:local-db); fi
```

## Tests

`src/tests/lib/seed/guard.test.ts` (`localDatabaseUrl()`) and
`src/tests/e2e/target.test.ts` (`e2eSetup()`):

- flag on: `localhost`, `127.0.0.1`, `[::1]` accepted; a remote host, a
  `nonprod`-fingerprinted string, `127.0.0.2`, `localhost.evil.test`,
  `?host=` and `?hostaddr=` refused;
- flag off: a loopback string refused (fingerprint), `nonprod` accepted as
  now;
- flag `true`, `0`: refused;
- flag set only in the env file: no effect (loopback still refused);
- `VERCEL` and `NODE_ENV=production`: refused with the flag on and off;
- empty, unparsable and non-postgres URLs refused;
- an exported `DATABASE_URL` that differs: refused with the flag on.

## Not in scope

- Running the suite in CI (the parking lot's end-to-end row stays).
- Changing what `yarn seed:nonprod` accepts.

## Changes after review (2026-12-14)

- **Port.** The env file may set `E2E_LOCAL_DB_PORT` (the script writes
  `5432`; unset means 5432). `localDatabaseUrl()` refuses a string whose
  port differs (a string without a port counts as 5432): a local port is
  how a tunnel brings a remote database here.
- **Starting the server.** As root, `yarn e2e:local-db` always runs
  `service postgresql start` itself, then waits up to 30 s for the cluster
  to answer `SELECT 1` as the postgres user before going on. The cloud
  environment's setup script stays as it is.
- **The server's own address.** After connecting, the script and the
  suite's sign-in (local mode only) ask `inet_server_addr()` and refuse
  anything but `127.0.0.1`, `::1` or `::ffff:127.0.0.1`. That catches a
  proxy or tunnel reaching the server over the network; a tunnel ending on
  the remote machine's own loopback still reports `127.0.0.1`, which the
  port check narrows and nothing closes.
- **The file's mode.** `.env.e2e-local` is written `600` and refused when
  group or other bits are set or another user owns it (root reads any
  file, so the mode alone would not do).
- **Identifiers.** The role and database go into SQL only as lowercase
  identifiers (not `postgres`), the password only as 16 or more letters
  and digits; the SQL goes to `psql` on stdin, so the password is never in
  the process list.
- **Chromium.** The cloud image ships Chromium revision 1243 under
  `PLAYWRIGHT_BROWSERS_PATH=/opt/pw-browsers`; Playwright 1.64 pins 1248,
  so the config takes `E2E_CHROMIUM_PATH` (process environment) as the
  executable: `E2E_CHROMIUM_PATH=/opt/pw-browsers/chromium yarn
test:e2e:local`.
