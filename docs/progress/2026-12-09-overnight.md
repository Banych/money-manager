# Overnight run, 2026-12-09

The night ran in auto mode from 06:19 to about 07:55 UTC and worked through a list of seven items (night `20261209-061908-fff236b9`). All seven are done, each as its own draft PR based on `master`, and the milestone has no open issue left (`next` found none). No item was parked, and nothing touched production. The night pushed only work branches and opened only draft PRs.

## Waiting for you

- **Merging PRs 185-191 and this report's PR.** All are drafts: mark each ready, then merge in the order below. Several of them remove a row from `docs/parking-lot.md` or edit `CLAUDE.md`. Each was cut from the same `master`, so after each merge the next one will be behind and may conflict in `docs/parking-lot.md`. Bring it up to date with `gh pr update-branch <n>`, or resolve the conflict, and wait for `CLEAN`.
- **Dependabot updates:**
  - The prettier-plugin-tailwindcss 0.8 update (Dependabot PR 174) was left out of the dependency PR. It crashes with this repository's prettier 3.5.3, so it probably needs a newer prettier, which may re-sort Tailwind classes across many files.
  - Once PR 191 merges, Dependabot PRs 169-173 and 175-178 should close themselves. If they don't, close them.
- **The PRs are not assigned to you:** `gh pr create --assignee` is refused overnight.
- **Removing the `/tmp/night-2026-12-09/wt-parking-tidy` worktree,** left by item 1.
- **`node_modules` in the main checkout now holds PR 191's install** (the dependency updates), while the checkout itself is on `master`. Run `yarn install --frozen-lockfile` on `master` if you work there before PR 191 merges.
- No spec was self-approved, no irreversible call was made, and no issue by anyone else was found.

## The stack, in merge order

| PR                                                             | What it does                                                                                                                                                                                                                                                                         | Proof                                                                                                                                        | Look at                                                                                                                                                                                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 185 `docs(parking-lot): drop discharged rows`                  | Removes the parking-lot rows the code has since closed, each one checked against `master`                                                                                                                                                                                            | CI `quality` success, `CLEAN`; task-reviewer-capable APPROVED                                                                                | Docs only. The table was padded by hand because Prettier could not run in that worktree; CI's `format:check` passed                                                                                                                                                      |
| 186 `fix(shopping): tab counts in the first paint`             | The shopping tab row's counts come with the server render, so the pills no longer widen after the page draws                                                                                                                                                                         | 1171 tests, exit 0; lint, format, `tsc` and build exit 0; CI run 48246207460 success, `CLEAN`; APPROVED after a fix to a `CLAUDE.md` line    | Recipes and Prices make two more household reads per server render. Browser checks are in `docs/browser-checks.md` on the branch                                                                                                                                         |
| 187 `fix(shopping): retry a line tick row once on a 5xx`       | A line tick retries a row once after a server error, as the one-row tick did                                                                                                                                                                                                         | 1169 tests, exit 0; checks exit 0; CI run 48248292763 success, `CLEAN`; APPROVED, two minors fixed                                           | An older race was left as it was: `mustQueue()` is read once before the loop                                                                                                                                                                                             |
| 188 `fix(shopping): count offline-queue sends as changes`      | A shopping change sent from the offline queue counts as a saved change, so Home refreshes on Back                                                                                                                                                                                    | 1171 tests, exit 0; checks exit 0; CI run 48250000622 success, `CLEAN`; APPROVED                                                             | Two minors are left: a change queued and then sent at once refreshes twice, and a run that stops partway counts nothing                                                                                                                                                  |
| 189 `fix(recipes): no time limit on a dish add Undo`           | Undo after adding a dish is no longer cut off by the 10 s write limit                                                                                                                                                                                                                | 1167 tests, exit 0; checks exit 0; CI run 48250957088 success, `CLEAN`; APPROVED, no findings                                                | Nothing                                                                                                                                                                                                                                                                  |
| 190 `fix(recipes): check refusals before creating kinds`       | A refused recipe save no longer leaves new kinds behind                                                                                                                                                                                                                              | 1174 tests, exit 0; checks exit 0; CI run 48253445838 success, `CLEAN`; APPROVED after one fix round; security-reviewer APPROVED, no defects | Three items are left in the PR body. JavaScript and Postgres may fold letter case differently, and the database collation was not checked. Each new name costs one or two extra queries. A foreign recipe id with a clashing name answers 409, not 404 (older behaviour) |
| 191 `chore(deps): Dependabot updates 169-178, one commit each` | Nine Dependabot updates, one commit each: jiti, typescript 5.9, dayjs, tw-animate-css, react-day-picker, lucide-react, react-hook-form, date-fns, lint-staged. The prettier plugin was picked and then reverted, and one cast in `offline-sync.ts` fixes TypeScript 5.9's lock types | `--frozen-lockfile` install exit 0; 1165 tests, exit 0; checks exit 0; CI run 48255497742 success, `CLEAN`; APPROVED, three minors           | Some commits in the middle fail `tsc` or `format:check` on their own, so squash-merge it to keep `git bisect` usable. None of the updates is a security update or a major                                                                                                |
| this report                                                    | The night's record                                                                                                                                                                                                                                                                   |                                                                                                                                              |                                                                                                                                                                                                                                                                          |

Master has 1165 tests; each PR's count includes its own new tests.

## Owed browser checks

None of these was checked in a browser. The guard refuses `node --env-file`, so the night could not mint a session cookie for a signed-in smoke test.

- **PR 186:** the tab counts on a cold load of Recipes, Prices and Receipts (the section added to `docs/browser-checks.md`).
- **PR 187:** a line tick during a short server error should retry once, not drop the tick straight away.
- **PR 188:** go offline on Shopping, finish a trip, go back online, then press Back to Home. The new entry should show without a reload.
- **PR 189:** add a dish to the list, then press Undo on a slow connection.
- **PR 190:** a refused recipe save (for example, the same kind twice) should leave no new kind in Prices.
- **PR 191:** the date picker (react-day-picker 9.14), the add and edit forms (react-hook-form 7.92) and the icons (lucide-react 0.577).

## Auto mode, refusals and alerts

- **Auto mode:** this session never fell back to prompting, and no earlier session of the night logged one.
- **ALERT line in the ledger:** item 1's first CI-wait loop re-sent a refused `gh api` call (a URL with `&`) about 20 times over 10 minutes, until the script timed out. Since then, loops stop on the first refusal.
- **Refused commands, by item:**
  - **Item 1, parking-lot tidy:** the `gh api` loop above. `ln` and `git worktree --no-track` were also refused, so later code items ran in the main checkout, each on its own branch.
  - **Item 2, shopping tab counts:** three `gh pr create` attempts were refused because a `cd` prefix was added (the REPL's cwd option). The fourth, without it, opened PR 186.
  - **Item 3, line tick retry:** `yarn prettier --write` was refused (`yarn run format` worked). The first push was refused because REPL interpolation added quotes; a plain command string worked.
  - **Item 4, offline-queue change count:** one stray `x` command from a REPL typo was refused and not retried.
  - **Items 5 and 6, dish Undo and recipe kinds:** no refusals.
  - **Item 7, dependency updates:** four refusals, none retried in the same form:
    - `gh label list`;
    - `git -c core.editor=true cherry-pick --continue`: the commit was made with `git commit --file` instead;
    - `node -p`;
    - `yarn run prettier --check <file>`: the whole `yarn run format:check` ran instead.
  - **All items:** `gh pr create --assignee` was refused, so no PR is assigned.
- **Allow-list entries to consider** (the overnight skill's Task 9 list):
  - `gh label list`;
  - `git cherry-pick --continue` without an editor, which needs `-c core.editor` or `GIT_EDITOR`;
  - `yarn run <script> <file args>` for one file.

## Morning follow-up (2026-12-09, by day)

At Vlad's request the stack was merged in order, each PR updated with the one before it, given a fresh green `quality` run and `CLEAN`, then merged: 185, 186, 187, 188, 189 and 190 with merge commits, 191 squashed (its middle commits failed `tsc` or `format:check` on their own), then this report. Every conflict was in `docs/parking-lot.md`, where both sides had only removed rows or 187 had reworded one; every removal was kept.

Before the merges, the owed browser checks ran in headless Chromium (Playwright, a session cookie minted with the local `NEXTAUTH_SECRET`) against a local branch merging 185-191, on `nonprod`:

| PR  | Check                                                                   | Result                                                                                                                       |
| --- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 186 | Tab counts on a cold load of List, Recipes, Prices, Receipts            | Pass: "List 27" and "Receipts 10" in the server HTML of all four, unchanged after hydration                                  |
| 187 | A line tick of two rows, the first PATCH answered with a fake 503       | Pass: that row retried once (200), the second went through, both ticked, no error toast                                      |
| 188 | Offline finish of a trip, back online, Back to Home                     | Pass (under `next start`): the queued finish was sent (201), and Home re-rendered with the new −€7.77 entry without a reload |
| 189 | Undo after adding a dish, each DELETE held 12 s                         | Pass: five 204s after 12.4 s, toast "Removed 5 items"                                                                        |
| 190 | Three refused saves (same kind twice, foreign category, missing recipe) | Pass: 400, 404, 404, and no new kind behind any of them                                                                      |
| 191 | Date picker, new-entry form, edit form, icons                           | Pass: Dec 8 picked and saved, edit saved, icons on four pages, no console errors                                             |

Not run: the airplane-mode item of PR 186's section in `docs/browser-checks.md` (a queued add counted on Recipes).

Found on the way: under `yarn dev` the offline finish answered 500 twice (Prisma P2010, "syntax error at or near $1", from the row-to-line `UPDATE` in `finishTrip()`). No PR touches that file. The same queued request went through under `next start`, and the statement ran fine from a plain `node` script against `nonprod`, so it looks like a dev-only fault, with the cause not confirmed. `CLAUDE.md` now says to check trip finishes against `next start`.

Everything the checks created was removed: both test trips undone, their two expenses and the test entry deleted, and `yarn seed:nonprod` re-run.

## Link

The same report as a private page: https://claude.ai/artifact/Dt3kHtbQEd3gav9QZ9TfiF
