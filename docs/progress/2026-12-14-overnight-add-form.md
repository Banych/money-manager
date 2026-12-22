# Overnight report, 2026-12-14 (add form)

Night `20261214-121137-821dae8f`, one item, cap $40 (you said go without
a figure; set from the last night's spend and logged as a call). Ran in
the main checkout on the phone. The item is done as a draft PR.

## Waiting for you

1. **PR 238, the add form (draft):** read it, then mark it ready and merge
   if it looks right. Its body's e2e line is from the first run (a
   profile menu flake); the last run is below. Overnight cannot edit a
   PR body.
2. **Calls made for you, each easy to change:**
   - The big amount is only on the "+" form (expense, income and
     transfer views). The edit form keeps its boxed amount.
   - The "+" dialog's title follows the toggle through the modal; the
     modals drop their subtitles.
   - Every date button reads "14 Dec 2026", Spending's From/To included
     (the shared picker).
3. **Still open from the morning:** the month-tap bug on Report and Home
   (failed again in tonight's last full run) and which fix to take; the
   last-used account preselect for the add form (needs a server read).
4. **Two flaky end-to-end tests**, not caused by this work, worth a small
   fix each:
   - `e2e/pages.spec.ts:53` "the profile menu has thumb-sized items"
     failed once in a full run and passed 30 of 30 alone: it measures the
     menu items without waiting for the menu's zoom to finish (the date
     picker spec polls for the same reason).
   - `e2e/date-picker.spec.ts:33` failed in two full runs today
     (yesterday's branch and this one) when its save's database
     transaction expired after 35 to 48 s (Prisma's 5 s limit), and passed
     alone each time. Its clean-up then failed too, leaving the seed entry
     an hour off: `yarn seed:nonprod` put it back. Why the save waited
     that long in the full suite is not known.

## The stack

- **PR 238, `feat/add-form-redesign` (draft):** the UI finishing pass's
  second PR.
  - The title follows the toggle (New expense, New income, Move money) on
    the page and in the dialog; no subtitle or "Transaction Type" label.
  - The amount is the form's large condensed figure with the account's
    currency sign (and "in EUR" for screen readers).
  - Sentence-case labels with a quiet "optional"; the note asks "What was
    it? e.g. Lidl".
  - Date buttons read "14 Dec 2026" (`dayLabel()`).
  - Edit entry, New account and Edit account share the new header.
  - The back arrow is "Back" (it was "Close modal" everywhere) and 44 px;
    a labelled one (Cancel) keeps its old height.
  - Proof: `yarn run lint`, `format:check`, `type-check`, `build` exit 0;
    `yarn test` 1408 passed (124 files); the last full e2e run 22 passed,
    1 failed (the month tap); the date-picker spec 1 passed alone after
    its database timeout; CI `quality` green. `task-reviewer-capable`
    (Opus) asked for changes once (Cancel had grown to 44 px beside a
    36 px Save, a title flash, a repeated description, the transfer amount
    losing its currency for screen readers, the placeholder reading as a
    value), then approved `4a94d05`.
  - Look at: the add form on your phone with an account remembered (the
    "€" before the amount), and the dialog switching titles.

## How the night ran

- No permission prompt reached auto mode's fallback; no ALERT line.
- Refused and rewritten: the plain `yarn lint`, `yarn format:check`,
  `yarn type-check` and `yarn prettier --write`. Overnight takes
  `yarn run <script>`, and `yarn run format` formats the whole tree (it
  changed only this branch's files).
