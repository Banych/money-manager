# Overnight run, 2026-12-12

Night `20261212-021655-0b0c483f`, started 02:16 and ended about 02:40 (UTC). One item was on the list: the shopping half of the UI pass, batch 1. It is done as a draft PR. Nothing was merged, marked ready or commented on. No milestone came after the list, so the night ended when the list was done.

## Decisions waiting for you

- **A self-approved plan.** The plan for items 3–6 (`/tmp/night-20261212/plan.md`) was approved after the plan-checker and an Opus review, with one revision. It was marked "self-approved overnight". No spec was needed: nothing touches the schema, an API route or a query.
- **Receipt line delete asks first instead of offering Undo** (item 6; the proposal allows either). Undo would have to add the line again, and the API cannot link the list items the delete put back to a new line, so they would show on the list twice. Easy to revisit.
- **The line's total ticks too.** The plan kept a list line's total outside the tap area; the build puts it inside, so a tap anywhere on the text ticks. The review noted it as a difference, not a problem.
- **A "Log it now" finish does not update the account the "+" form remembers.** It only reads it. Revisitable.
- **Nothing was parked, and no issue went unbuilt.**

## The stack, in merge order

### 1. PR 211: shopping half of the UI pass, batch 1 (`feat/ui-pass-shopping`, into `master`)

- **What it does:**
  - Home, Spending, the report, an entry's page and its edit page show loading shapes like the page (item 3).
  - Finish trip starts on the remembered account, names the currency in "Amount paid (PLN)", and says under a disabled Finish trip what is missing (item 4).
  - Tapping a shopping line's text ticks it; the partner's line stays disabled (item 5).
  - Removing a receipt line asks first and then says what happened; the trash waits while the delete is sent (item 6).
- **Proof:**
  - Local: lint exit 0 (two existing console warnings), format check exit 0, type-check exit 0, `yarn test` 120 files and 1371 tests passed, exit 0, build exit 0.
  - CI: `quality` run 48920014002 on head `915bc85` passed, 120 files and 1371 tests. GitHub reports the PR `CLEAN`.
  - Review: an Opus whole-branch review approved `05ae50e`. Two of its minor notes were fixed in `915bc85`: the reason line is announced to screen readers, and a second confirm sends no second delete.
  - End-to-end, run by day on 2026-12-12 against `nonprod` (`yarn test:e2e`): the first run on `915bc85` had 8 passed and 1 failed. The shopping test looks for the button "Tick Rice", and dropping the tick button's label had renamed it. `8d7c7ca` brings the label back, with the line's text as its description: 9 passed, unit tests 120 files and 1374 passed, CI run 48976717129 passed, PR `CLEAN`.
- **What to look at:** on the phone, signed in:
  - how long each page waits on mobile data, and the loading shapes;
  - that the "+" modal over Spending does not flash the Spending shapes;
  - the preselected account in Finish trip, and the reason line with the keyboard up;
  - a tap on a row's name;
  - the receipt delete's question and its message;
  - whether a screen reader says "Loading…".
  - Known limit: a month or currency link on the report or Home changes only the URL's search part, which does not show the loading shapes.

## How the night ran

- Auto mode never fell back to prompting. The ledger has no ALERT lines.
- The guard refused three ordinary steps:
  - `yarn run prettier --write <files>`: Prettier ran as `yarn run format` over the tree instead, and only the touched files changed;
  - the end-to-end suite with `E2E_ENV_FILE` set to the main checkout's `.env`: not run that night; run by day afterwards (see PR 211's proof). It covers page renders and the list's add, tick, untick and delete only, so the other phone checks above are still owed;
  - a shell loop over files.
