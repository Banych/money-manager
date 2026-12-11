# Overnight run, 2026-12-10

The night ran in auto mode on the phone from about 00:29 to 02:47 UTC (night `20261210-002933-a99bada3`). It ended at the $40 spend cap, at $45.14 spent. Six of the seven items are done, each as a draft PR. Item 7, the prettier and prettier-plugin-tailwindcss bump, was not started overnight (done by day as PR 203). No item was parked. The night touched neither the live database nor the live site, and pushed only work branches and draft PRs.

## Waiting for you

- **Specs and plans self-approved overnight**, each after an Opus review and the plan-checker: the idempotent entry create (PR 197), the offline queue for money entries (PR 198) and the Spending list total with the "No category" filter (PR 199). All three merged by day on 2026-12-10; read them for what they decided.
- **The `clientId` migration (`20261210120000_transaction_client_id`, PR 197)** was applied by day on 2026-12-10: to the shared test database at 11:27 UTC (before and after checks passed), then to the live database by Vlad with `scripts/migrate-prod.sh` (the after check printed the index). It went through the pooled host and still applied.
- **Five decisions in the UI/UX proposal (PR 200):**
  - which batches to build;
  - whether to fix the edit form keeping the wrong category now, on its own;
  - whether to ask for the typed name on account delete, which today is asked only for names over 12 characters;
  - whether Edit account keeps its balance field;
  - whether to reopen the redesign's "tokens only" rule for the screens it touches.
- **The proposal's private artifact was not published.** The overnight guard refused it because the text holds the live-target word inside an ordinary shopping word. I didn't reword the text to get past the guard. Publish it by day if you want it.
- **Item 7 (prettier with prettier-plugin-tailwindcss 0.8.1, Dependabot PR 174)** was done by day as PR 203: one PR with the bump, prettier's own reformat and the class re-sort as separate commits, since `format:check` fails on the bump alone. Dependabot PR 174 closed when it merged.
- **PRs 196 to 203** still lack the assignee, milestone and labels (PRs 200 and 202 get `documentation`), though all are merged.
- **The wake lock and the battery exemption** for the terminal app were never confirmed.

## By day, 2026-12-10

Merged into `master`, one at a time on Vlad's go-ahead, each after its `quality` run on the final head: PR 204 (`fa1fcb8`), 196 (`094158f`), 197 (`bcee8b6`), 198 (`643faed`), 199 (`c3e93da`), 200 (`a631003`), 201 (`8c0ea65`) and 203 (`034e09d`). Every merge that changed code got a successful production deployment. PRs 198, 199 and 203 conflicted with earlier merges and were brought up to date with a merge commit:

- **PR 198:** sign-out now counts and clears both queues (`queueStore` from PR 196 and the money-entry queue). The money-entry queue still lacks PR 196's guards; parked.
- **PR 199:** both sides' imports and test mocks kept.
- **PR 203:** the report's "No category" link from PR 199 kept, then the class re-sort run again on the files merged since.

PR 199's browser check ran on production on 2026-12-11: the report's Other row for November in EUR (€2,766.23) matched a list with the row's filters, whose total line read 10 entries, −€2,766.23, and November has no EUR "No category" row, so a list filtered to it was empty, as it should be. The "No category" link itself has no production data to open yet. The e2e suite's first run against the shared test database (PR 201) passed on 2026-12-10: from the main checkout on the phone, `yarn build` then `yarn test:e2e`, 9 passed in 30.3 s, exit 0.

## The stack, in merge order

| PR                               | What it does                                                                                                                                                      | Proof                                                                                                                                                                                       | Look at                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 196 `fix/queue-races`            | Fixes four offline-queue and sign-out races (line ticks, double counts, partial runs, a sign-out during a send)                                                   | `yarn test` 1208 passed (the PR body wrongly says 1205); CI run 48442820617 success; task-reviewer-capable APPROVED after one fix wave                                                      | The hook's `meta.onlyQueued` wiring is untested (hooks are not renderable in Vitest)                                                                                                     |
| 197 `feat/transaction-client-id` | `POST /api/transactions` is idempotent: an additive `Transaction.clientId`, and a repeat answers the stored entry                                                 | `yarn test` 1204 passed, 110 files (the PR body wrongly says 1202); CI run 48446055031 success; APPROVED; security-reviewer: no findings                                                    | Done: the migration is on both databases (above); merged as `bcee8b6`, CI run 48546520104 (1238 tests)                                                                                   |
| 198 `feat/money-entry-queue`     | The add form and the "+" modal queue an entry while offline. Stacked on 197                                                                                       | `yarn test` 1261 passed, 116 files; lint, formatting, type-check and build exit 0; APPROVED after two fix waves; security-reviewer: no findings                                             | Done: retargeted to `master`, merge conflict in sign-out resolved (see "By day"); merged as `643faed`, CI run 48548880291 (1295 tests)                                                   |
| 199 `feat/list-sum`              | A Spending list total while filtered, and a "No category" filter linked from the report's row                                                                     | `yarn test` 1212 passed, 110 files; CI run 48454075816 success; APPROVED; security-reviewer: no findings                                                                                    | Checked on production 2026-12-11 with the Other row (November, EUR: 10 entries, −€2,766.23 on both); no "No category" row there yet                                                      |
| 200 `docs/ui-pass-proposal`      | A UI/UX proposal, written from three Opus code readings; nobody saw a screen                                                                                      | Formatting check exit 0; APPROVED after two re-reviews                                                                                                                                      | The five decisions above                                                                                                                                                                 |
| 201 `test/e2e-local`             | A local Playwright end-to-end suite that signs in with a session cookie minted from the env file's secret, guarded to the shared test database and a local server | `yarn test` 1210 passed, 111 files; lint, formatting, type-check and build exit 0; CI run 48458886594 success; APPROVED, with a fix-wave re-review; security-reviewer APPROVED, no findings | Not run overnight (the guard refused linking `.env` into the worktree and setting `E2E_ENV_FILE`). First run after the merge, main checkout on the phone: all 9 passed in 30.3 s, exit 0 |
| 203 `build/prettier-tailwind`    | prettier 3.10.2 and prettier-plugin-tailwindcss 0.8.1, the class re-sort, the lint doc pointing at the config files (added by day)                                | `yarn test` 1333 passed, 118 files, on the final merge; CI run 48555556558 success; APPROVED by the whole-branch review                                                                     | Merged as `034e09d`; a checkout needs `yarn install` before Prettier gives the same answer as CI                                                                                         |
| this report                      | The night's record                                                                                                                                                |                                                                                                                                                                                             |                                                                                                                                                                                          |

Master had 1192 tests (110 files) at preflight. Each PR's count includes its own new tests.

## Auto mode, refusals and alerts

- **Auto mode:** no session of the night fell back to prompting.
- **ALERT lines in the ledger:** none.
- **Allow-list friction:**
  - The live-target substring also matches ordinary words: the shopping item word, the `src/app/shopping/` item pages, and the shared test database's own name. This refused reading the seed script and the artifact publish.
  - `yarn --cwd`, `yarn add` with flags (`@playwright/test` went in through `package.json` and a plain `yarn install`), `yarn test:e2e` without `run`, `ln`, and setting `E2E_ENV_FILE` were refused.
  - `yarn prisma`, `yarn vitest`, `node -e` and `node --env-file` were refused too.
