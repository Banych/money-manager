# Overnight report, 2026-12-14 (third night)

Night `20261214-142052-821dae8f`, two items, cap $30. It ended after the
first item on the spend cap: the Stop hook counted $46.32 against the $30
cap. That count covers this whole session's transcript, the day's work
before the night included (two overnight runs, PRs 237 to 241), not only
this night's minutes; a cap for a night started in a long session needs
room for that.

## Waiting for you

1. **PR 242, the profile menu test (draft):** read it, mark it ready and
   merge if it looks right.
2. **More on screen on a phone (PR 6 without Shopping): not built.** The
   cap ended the night before it started; nothing of it exists on any
   branch. The plan given before the night still stands: compact week
   strip on an empty week, a thin baseline for past days with nothing,
   account names at full width with the 30-day line on the second line,
   Home's tiles top-aligned with an odd last tile spanning both columns.
3. **The date picker's slow save in full end-to-end runs** (35 to 48 s,
   then "Transaction already closed") is still unexplained; not part of
   this night.

## The stack

- **PR 242, `test/e2e-menu-wait` (draft):** the profile menu test in
  `e2e/pages.spec.ts` waits for the menu's zoom-in animation to finish
  before measuring; mid-zoom (95%) a 44 px item reads about 42 px, which
  failed once in a full run. Limits and items unchanged.
  - Proof: `yarn run lint`, `format:check`, `type-check` exit 0; that
    test with `--repeat-each=10`: 10 passed; full e2e 24 passed, 0
    failed; CI `quality` green. `task-reviewer-capable` (Opus) approved,
    no finding above minor.

## How the night ran

- No permission prompt reached auto mode's fallback; no ALERT line before
  the cap.
- Refused and rewritten: `yarn prettier --write` (overnight takes
  `yarn run format`).
- `crossSessionInbound` was not set for this night.
