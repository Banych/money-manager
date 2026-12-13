# Overnight, 2026-12-13

Night `20261213-003314-edb91b80` (overnight mode, auto mode, Pocket Shell),
00:33 to about 02:15. List approved by Vlad ("go, $60 cap, wake lock on, move
them"): issues 217, 222, 221, then 220 split in two (220a, 220b), as more
than one session's work. All five are done, each a draft PR with a green
`quality` run, `CLEAN`, and an approving whole-branch review
(`task-reviewer-capable`, opus). Nothing is merged, marked ready or
commented on.

## Decisions waiting for you

- **No spec was self-approved and nothing was parked as irreversible.** No
  item touched the schema, an API contract or auth.
- **Calls made overnight (all reversible, logged in the ledger):**
  - Issue 221: a tile with no category shows an en dash; the landing page's
    cards lose their buttons and gain Recipes and Prices; Save on the edit
    page goes to the entry page with `router.replace`; tab titles name the
    page's kind. The older titles "Add Account" and "Account Details" keep
    their capitals.
  - Issue 220a: tap feedback uses Next's `useLinkStatus()` (the tapped link
    pulses, the region it changes dims with `aria-busy`: the whole report,
    only the hero on Home); while the session loads, the top bar shows a
    32 px blank the avatar's size instead of "Loading...".
  - Issue 220b: the report's outline always shows a two-chip currency row,
    though the page shows chips only for a month with two currencies; a
    one-currency month moves up by one row (56 px) when it lands.
- **PR 226's body is out of date:** it still describes the earlier,
  truncating layout; the status line now sits under the name across the
  row. `gh pr edit` is refused overnight, so the body needs fixing by hand.

## The stack, in merge order

The five PRs are parallel, each cut from `master`; merge in any order, with
`gh pr update-branch` for the ones left behind.

1. **PR 226, Accounts: neutral "Not checked yet" on one line (issue 217).**
   Branch `fix/accounts-check-label`, head `1a7c52e`, `quality` run 49048809831. Review: APPROVED; labels whole at 360, 390 and 1280 px, no
   overlap. Look at: a stray dot when the status wraps (minor, left); long
   account names are parked for clamping.
2. **PR 227, dialog follow-ups (issue 222):** the close button stays at the
   top while a dialog scrolls; the "+" modal no longer jiggles by 6 px (cause
   measured: Radix Select's hidden native select had the fixed dialog box as
   its containing block). Branch `fix/dialog-follow-ups`, head `c072c0d`,
   run 49051067111. Review: APPROVED with three minors, two test hardenings
   applied. Left: no end-to-end test for a dialog whose default body
   scrolls. **Phone check:** open the finish trip dialog with a long list
   and see that the ✕ stays at the top while it scrolls.
3. **PR 228, small polish (issue 221):** the five items, with the calls
   above. Branch `fix/small-polish`, head `ab01ad0`, run 49052420126.
   Review: APPROVED after one fix (the landing test counted sign-in links
   before the top bar settled).
4. **PR 229, loading feedback 1 (issue 220a):** month and currency taps on
   the report and Home show they registered; the top bar's "Loading..." is
   gone. Branch `fix/loading-feedback-taps`, head `6abe33e`, run 49053406954. Checks: `yarn test` 123 files, 1398 tests passed; lint exit
   0 (the two existing `no-console` warnings); `format:check`, `build`,
   `type-check` exit 0; `test:e2e` 14 passed. Review: APPROVED, three
   minors left: no end-to-end test for Home's currency chips (the seed would
   need two currencies with spending this month); CLAUDE.md's end-to-end
   paragraph does not name `loading-feedback.spec.ts`; on desktop the
   top-bar links still appear when the session lands (pre-existing).
   Suspected, not verified: a Back or `router.refresh()` that interrupts a
   pending link could leave the region dimmed until the next render.
   **Phone check:** on slow 4G, tap the report's month arrows and currency
   chips.
5. **PR 230, loading feedback 2 (issue 220b), `Closes #220`:** the
   report's outline has the currency chips; the edit page's outline draws
   the form's six fields, its title row and buttons; the font list ends in
   `system-ui, sans-serif` (Archivo's own fallback face is
   `local("Arial")`, which Android lacks, so the first paint fell to a
   serif face), with the font variable moved to `<html>`. Branch
   `fix/loading-skeletons-font`, head `50d83fb`, run 49054749707.
   Checks: `yarn test` 122 files, 1391 tests passed; lint exit 0 (same two
   warnings); `format:check`, `build`, `type-check` exit 0;
   `test:e2e` 15 passed, and the three new tests
   (`e2e/loading-shapes.spec.ts`) fail against master's code. Review:
   APPROVED, five minors left: `global-error.tsx` has its own `<html>`
   without the font variable, so the root layout's error screen still falls
   to the default serif (pre-existing, parked); the test assumes the outline
   streams before the page (it would time out, never pass falsely); the font
   test checks the declared list, not the first paint; the Cancel/Save
   outline row is not measured; the one-row move above. **Phone check:** on
   slow 4G, cold-load the report and an entry's edit page.

PR 229 and PR 230 both close parts of issue 220; only PR 230 carries
`Closes #220`, so merge PR 229 first or together.

## How the night ran

- **Auto mode did not fall back to prompting.** The ledger has no ALERT
  line. `~/.claude/overnight/alerts.log` could not be read from the night
  (the guard refuses the overnight state).
- **The guard refused ordinary work** (candidates for the allow-list):
  `yarn -s prettier --check`; a shell `for` loop with `rg $f`;
  `SendMessage` (a re-review needs a fresh agent); `/usr/bin/find`; a loop
  combining `git` with `sed`; `node -p` and `node -e`; a reviewer's
  `sed` with two ranges; `npx prettier --write` on a path with `[id]` in
  it ("[id] is fenced"; the file tools wrote it, and `git add` took it).
- **Working in the main checkout, one branch at a time:** a `cd` into a
  `/tmp` worktree is reset by the harness, and `yarn --cwd` is refused.
- **Leftovers from before the night, untouched:** the remote branches
  `fix/date-picker-time`, `docs/date-picker-phone-checks` and
  `docs/issue-214-screenshots`; the worktree
  `.claude/worktrees/balance-check-spec`.

Published as a private artifact:
https://claude.ai/artifact/5JPY3wvQVZYXgf8az76TLn
