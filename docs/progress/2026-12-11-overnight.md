# Overnight run, 2026-12-11

Night `20261211-143211-1a46ca19`, started 14:32 and ended about 15:15 (UTC). Two items were on the list; both are done as draft PRs. Nothing was merged, marked ready or commented on. No milestone came after the list, so the night ended when the list was done.

## Decisions waiting for you

- **None self-approved.** Neither item needed a spec. Both follow your five UI-pass rulings of 2026-12-11, recorded in `docs/superpowers/specs/2026-12-10-ui-pass-proposal.md` on `feat/money-forms`.
- **Two reviewer notes on the account delete were left unfixed** and are listed in PR 208's body:
  - The entry count is read when the page renders. Entries the partner adds afterwards that net to zero would still go with a one-tap delete. A fix would have the delete route compare the count under its lock.
  - The typed name is not cleared when the dialog is cancelled. This was already so before the change.
- **Label on PR 207:** it is labelled `enhancement`. The category reset is a bug fix, so add `bug` if you want it counted as one.
- **Nothing was parked, and no issue went unbuilt.**

## The stack, in merge order

### 1. PR 207: money forms from the UI pass, batch 1 (`feat/money-forms`, into `master`)

- **What it does:**
  - The new-account modal closes on save, and the full page opens the new account.
  - Changing an entry's type resets its category.
  - The new-account balance takes a minus or an empty field.
  - Edit account drops its balance field and points to the bank check (ruling 4).
- **Proof:**
  - `yarn test`: 119 files, 1341 tests passed, exit 0.
  - Lint, format, type-check and build: exit 0 each.
  - CI Code Quality run 48806708290: success, with 119 files and 1341 tests in its log.
  - Whole-branch review (Opus): the first pass asked for four changes, all fixed; the second pass approved.
- **What to look at:** the device checks listed in its body.

### 2. PR 208: account delete asks for the name only when the account has entries (`feat/account-delete-confirm`, into `feat/money-forms`)

- **What it does (ruling 3):**
  - The dialog asks for the typed name only when the account has entries, and says how many go with it ("Deleting Caixa removes its 48 entries. This cannot be undone."). An empty account deletes on one tap.
  - The 12-character name rule is gone.
  - The entries are counted in the household by `getAccountEntryCount()` alongside the account page's other reads.
- **Proof:**
  - `yarn test`: 119 files, 1349 tests passed, exit 0.
  - Lint, format, type-check and build: exit 0 each.
  - Whole-branch review (Opus): approved, with the two minor notes above.
  - Vercel preview: built.
- **No CI run yet:** GitHub started no Code Quality run for this head in 11 minutes, because the workflow runs only on PRs into `master`. Once PR 207 merges, retarget PR 208 to `master`. Retargeting alone starts no run (CLAUDE.md), so push a commit or close and reopen the PR.
- **What to look at:**
  - On the phone, an account with entries asks for the name and shows the count, and a new empty account deletes on one tap.
  - The dialog in light and dark.

## Device checks owed

- From the start of the night: the phone's wake lock and battery exemption were not checked.

## After the night (2026-12-11 and 12)

- **Fixes on PR 208, on Vlad's go-ahead:** closing the delete dialog now clears the typed name and any error in it (`3a17d72`, not reviewed; `yarn test` 119 files, 1349 tests, exit 0; lint, format, type-check and build exit 0). The stale entry count is parked in `docs/parking-lot.md` (`4e8cf3f`).
- **Merged, on Vlad's go-ahead:**
  - PR 207 as `ee750d6`, which Vercel deployed to Production.
  - PR 208, retargeted to `master` and brought up to date, which started its first CI run: Code Quality run 48820380170 succeeded, with 119 files and 1349 tests in its log. Merged as `e5722e8`, which Vercel deployed to Production.
  - PR 209 (this report) as `5ba8275`.
- **Device checks, passed on production (Vlad, 2026-12-12, phone):** two throwaway accounts, both deleted at the end.
  - A new account from the Accounts modal: `abc` refused, `-300` saved, the modal closed.
  - From `/accounts/new` with the balance left empty: the account opened at 0.00.
  - Edit account, both modal and page: no balance field, and the bank-check button.
  - An expense changed to Income: the category reset to "No category".
  - Delete of an empty account: one tap, with the no-entries text.
  - Delete of an account with one entry: the count shown, the name required, the field empty after a cancel.
  - The delete dialog in dark mode.
- **The morning report's artifact** was published after `/overnight stop`. The guard had refused it overnight because the report names the production database.

## Other open items carried over

- Deleting the `prod` connection string in the Prisma console.
- The "No category" link checked on production.
- The money-entry queue's parked sign-out guards.

## How the night ran

- **Auto mode:** it did not fall back to prompting. Two calls were refused by the overnight guard and rewritten:
  - a `git add` of a path with `[id]` in it, read as a glob, which became `git add --update`;
  - a read of the alerts log, which the guard keeps out of reach of the night.
- **ALERT lines:** none appear in the ledger's log. The alerts log itself could not be read overnight, so check `~/.claude/overnight/alerts.log` for this night's id.
- **Learned:** a PR based on another work branch (not one of GitHub's stacks) gets no `quality` run, which matches the workflow's `branches: [master]` filter. CLAUDE.md records that GitHub's stacks did run CI on every PR, so the two behave differently.
