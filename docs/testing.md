# Testing

## Unit tests

`yarn test` is Vitest (`vitest.config.mts`, tests in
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
order (`src/tests/api/transactions.id.route.test.ts`).

## End-to-end tests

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
once scrolled to the end, and that a long note wraps; three more delete
a line with no signal (added once, added twice, and with a second row still waiting in the offline
queue) and check the message and what stays. The modal layers test
(`e2e/modal-layers.spec.ts`, saves nothing) checks that Escape or a tap
outside a calendar or select in the "+" dialog closes only that and keeps
what was typed, and that a tapped day is taken. The date picker test
(`e2e/date-picker.spec.ts`) moves a three-day-old seed entry an hour earlier
through the time input, in `Europe/Warsaw` with the `tz` cookie preset (no
first-visit zone refresh mid-test), and puts the date back after. The accounts tests (`e2e/accounts.spec.ts`, 390 px wide)
check that each row's check status shows whole on one line under the name,
and that a never-checked account's status is neutral (skipped when every
account has a check); two more make an account named `e2e <digits>`, add
entries while its delete dialog is open and check that the dialog asks
again, and that a toast says so after Escape or Back, then remove every
account of that name.
The entry-send tests (`e2e/sign-out.spec.ts`) hold the "+" form's request and
cut it: the entry must be kept, also while the browser is offline. Their sign-out
test answers the sign-out itself (a real
one would end the suite's session) with a `#hash` address, which navigates
without unloading the page, so what runs after the clear can be seen.
The entry-leave tests (`e2e/entry-leave.spec.ts`) tap Home from Home, a full
page load, while an entry is still being sent, saved or not, and check that it
ends up saved once; after each test every account named `e2e leave <digits>`
goes, with its entries. They also passed before the `pagehide` step was added:
Chromium keeps the entry either way.
The transfer tests (`e2e/transfer.spec.ts`) save transfers between two new
accounts named `e2e transfer <digits> from` and `to`, lose or hold the answer
or swap it for a 500, and check that one is saved; after each test every account of that name goes,
with its transfers. Two sends of one id at once may not race on a given run:
the lost race itself is covered by the route's unit test.
The "Log as expense" tests (`e2e/log-expense.spec.ts`) write two refused trips,
alike but for their ids, into the phone's shopping queue, hide the first save
behind a 500 or a reload, and check that a second tap logs nothing more; after
each test every account named `e2e expense <digits>` goes, with its entries.
Two more finish a trip in the dialog with no signal, answer its last send with
a 504, saved or not, and check that "Log as expense" leaves one expense. A
finish takes every item the signed-in user has ticked, so these undo the trip
and tick those items again; a kind or shop the household lacks would stay in
the database, so they use a seed kind and the last used shop.
`getByLabel` matches hidden elements too: on a reload right after a save, a
second copy of the form sat in a hidden `<div id="S:…">` for under 100 ms
(which refresh streamed it is not confirmed), and a strict locator fails at
once on two matches; filter it with `{ visible: true }` (`getByRole` skips
hidden elements already; seen 2026-12-12). Not in CI (no throwaway database
yet: the parking lot's end-to-end row).

## Local-database mode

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
with 1243, 26 of 27 passed, the one failure the month-tap flake, since fixed,
2026-12-18). The
script's `E2E_LOCAL_DB=1 …` prefix needs a POSIX shell (not Windows
`cmd`).
