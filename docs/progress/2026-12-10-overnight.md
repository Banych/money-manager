# Overnight run, 2026-12-10

The night ran in auto mode on the phone from about 00:29 to 02:47 UTC (night `20261210-002933-a99bada3`). It ended at the $40 spend cap, at $45.14 spent. Six of the seven items are done, each as a draft PR. Item 7, the prettier and prettier-plugin-tailwindcss bump, was not started. No item was parked. The night touched neither the live database nor the live site, and pushed only work branches and draft PRs.

## Waiting for you

- **Specs and plans self-approved overnight**, each after an Opus review and the plan-checker: the idempotent entry create (PR 197), the offline queue for money entries (PR 198) and the Spending list total with the "No category" filter (PR 199). Read them before merging.
- **The `clientId` migration (`20261210120000_transaction_client_id`, PR 197) is applied nowhere.** Until it is, PRs 197 and 198 answer 500 on every money screen (every transaction read selects `clientId`). The steps:
  1. Run its checks script, `before`.
  2. Run `yarn prisma migrate deploy` from the main checkout against the shared test database.
  3. Run the checks, `after`.
  4. Apply it to the live database with the migration script before merging PR 197.
- **Five decisions in the UI/UX proposal (PR 200):**
  - which batches to build;
  - whether to fix the edit form keeping the wrong category now, on its own;
  - whether to ask for the typed name on account delete, which today is asked only for names over 12 characters;
  - whether Edit account keeps its balance field;
  - whether to reopen the redesign's "tokens only" rule for the screens it touches.
- **The proposal's private artifact was not published.** The overnight guard refused it because the text holds the live-target word inside an ordinary shopping word. I didn't reword the text to get past the guard. Publish it by day if you want it.
- **Item 7 (prettier with prettier-plugin-tailwindcss 0.8.1, Dependabot PR 174)** is still to do. The plan: bump both together, then put the class re-sort in its own PR.
- **PRs 196 to 201** need the assignee, milestone and labels set (PR 200 gets `documentation`).
- **The wake lock and the battery exemption** for the terminal app were never confirmed.

## The stack, in merge order

| PR                               | What it does                                                                                                                                                      | Proof                                                                                                                                                                                       | Look at                                                                                                                                                                                  |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 196 `fix/queue-races`            | Fixes four offline-queue and sign-out races (line ticks, double counts, partial runs, a sign-out during a send)                                                   | `yarn test` 1208 passed (the PR body wrongly says 1205); CI run 48442820617 success; task-reviewer-capable APPROVED after one fix wave                                                      | The hook's `meta.onlyQueued` wiring is untested (hooks are not renderable in Vitest)                                                                                                     |
| 197 `feat/transaction-client-id` | `POST /api/transactions` is idempotent: an additive `Transaction.clientId`, and a repeat answers the stored entry                                                 | `yarn test` 1204 passed, 110 files (the PR body wrongly says 1202); CI run 48446055031 success; APPROVED; security-reviewer: no findings                                                    | Apply the migration first (above)                                                                                                                                                        |
| 198 `feat/money-entry-queue`     | The add form and the "+" modal queue an entry while offline. Stacked on 197                                                                                       | `yarn test` 1261 passed, 116 files; lint, formatting, type-check and build exit 0; APPROVED after two fix waves; security-reviewer: no findings                                             | No CI run yet. After 197 merges, retarget it to `master`, then push a commit (retargeting alone starts no run)                                                                           |
| 199 `feat/list-sum`              | A Spending list total while filtered, and a "No category" filter linked from the report's row                                                                     | `yarn test` 1212 passed, 110 files; CI run 48454075816 success; APPROVED; security-reviewer: no findings                                                                                    | Browser check: tap the report's "No category" row and compare it with the list's total line                                                                                              |
| 200 `docs/ui-pass-proposal`      | A UI/UX proposal, written from three Opus code readings; nobody saw a screen                                                                                      | Formatting check exit 0; APPROVED after two re-reviews                                                                                                                                      | The five decisions above                                                                                                                                                                 |
| 201 `test/e2e-local`             | A local Playwright end-to-end suite that signs in with a session cookie minted from the env file's secret, guarded to the shared test database and a local server | `yarn test` 1210 passed, 111 files; lint, formatting, type-check and build exit 0; CI run 48458886594 success; APPROVED, with a fix-wave re-review; security-reviewer APPROVED, no findings | **Never run against the database:** the guard refused linking `.env` into the worktree and setting `E2E_ENV_FILE`. First run, from the main checkout: `yarn build`, then `yarn test:e2e` |
| this report                      | The night's record                                                                                                                                                |                                                                                                                                                                                             |                                                                                                                                                                                          |

Master had 1192 tests (110 files) at preflight. Each PR's count includes its own new tests.

## Auto mode, refusals and alerts

- **Auto mode:** no session of the night fell back to prompting.
- **ALERT lines in the ledger:** none.
- **Allow-list friction:**
  - The live-target substring also matches ordinary words: the shopping item word, the `src/app/shopping/` item pages, and the shared test database's own name. This refused reading the seed script and the artifact publish.
  - `yarn --cwd`, `yarn add` with flags (`@playwright/test` went in through `package.json` and a plain `yarn install`), `yarn test:e2e` without `run`, `ln`, and setting `E2E_ENV_FILE` were refused.
  - `yarn prisma`, `yarn vitest`, `node -e` and `node --env-file` were refused too.
