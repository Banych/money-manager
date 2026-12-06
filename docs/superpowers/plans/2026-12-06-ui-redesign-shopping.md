# UI redesign, Shopping PR (4): Implementation Plan

> Executed inline in the main session, as the Spending PRs were.

**Goal:** Turn `/shopping` into the redesign's Shopping screen: tabs, the
list by aisle colour, a rows/tiles switch, and shop mode with the cobalt
progress block, your basket, the partner's collapsed, and "Finish trip" kept
at the bottom.

**Spec:** `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`,
"Decisions made in the brainstorm" (Shopping), "The plan of PRs" item 4,
"Settled after the builder check" (partner's ticks, Receipts tab), "Left to
the builder" (the shrinking hero). Mockup:
`docs/superpowers/specs/2026-12-05-ui-redesign/shopping.png`. Branch
`feat/ui-shopping`, cut from `origin/master` at `435a7ef`.

## Acceptance criteria (agreed in chat, 2026-12-06)

1. Shop mode (on while you have a tick not on a trip): a cobalt block with
   "N of M" and a bar in two segments (your basket, the partner's) that
   shrinks to a thin bar once the list scrolls; below it what is left by
   aisle (colour, name, count), "Your basket", and the partner's basket
   collapsed; "Finish trip" stays at the bottom above the tab bar. Outside
   shop mode no block, and the partner's ticks stay in their aisle, struck
   through with their name.
2. A rows/tiles switch in both modes, kept per device in `localStorage`;
   tiles in the aisle colour with `readableTextOn()` text; a tap ticks or
   unticks your own; the partner's tiles are greyed. The offline queue and
   the 15 s refresh are unchanged.
3. Tabs: List · N, Recipes, Prices, Receipts (N waiting); Receipts opens
   `/shopping/trips`, the trips still waiting for prices.
4. The list screen's files use tokens only.

## Departures and readings (my calls, revisitable)

- **Dark mode is not switched on here** (Vlad, 2026-12-06): 182 palette
  colours remained in 42 files, most outside shopping, so the switch to the
  media query and `themeColor` per scheme go into a final PR of their own,
  after the Report and Accounts PRs. That reverses the spec's "dark mode in
  the Shopping PR"; the spec's own condition (no hard-coded grey left
  anywhere) is kept.
- **Order:** Shopping before Report and Accounts. The spec moved it last
  because the recipes work rewrote the same files; that work has merged.
- **"N of M" counts lines** as the list shows them (one line per kind, ticked
  rows per person), the spec's "open items" read that way.
- **"Your basket"** in shop mode follows the mockup; the spec names only the
  partner's section.
- Delete and the ▾ breakdown stay in the rows view; a tile only ticks.
- The mockup's shop name in the block is left out (the spec: a shop is
  chosen only when finishing). The add form stays at the top.
- The shrink: the full block stays in the page's flow and scrolls away; once
  it has passed under the top bar (an `IntersectionObserver`, the bar's
  height measured, not hard-coded), a fixed thin bar fades in. The page's
  height never changes, so scroll anchoring or a short list cannot bounce
  it (the first build resized a sticky block, which the review showed could
  loop; checked after the change: 21 scroll positions, page height constant).
- Entering or leaving shop mode scrolls the page by the block's height, so
  the list stays under the finger (a second quick tap after the first tick
  would otherwise land on another line); at the top of the page this starts
  shop mode with the block scrolled away and the thin bar showing. The
  scroll is set from the position before the change, since at the end of
  the page the browser has already clamped it to the shorter page (an absolute
  position, so the browser's scroll anchoring cannot add to it; anchoring
  stays on for banners and the partner's new lines). Measured: entering from
  the top, scrollY 0 → 102; from mid-list, 757 → 859; leaving at the end of
  the page, 2144 → 2042 (the block's 102px each time). Lines still move
  when ticks move them between an aisle and a basket, by design.
- The partner is shown in the shopping yellow everywhere (the block's
  segment, their tick, their name, their basket's dot): orange on cobalt
  would not read.

## Steps

1. Screen rules in `src/lib/shopping/shop-view.ts` with tests:
   `isShopMode()`, `shoppingProgress()`, `shopSections()`,
   `basketLabel()`, `parseListView()`.
2. Aisle headers (`aisleColor()` dot and count) and `shopping-tabs.tsx`.
3. The row in tokens: square tick, dish tag, whose basket, total on the right.
4. `shopping-list-tile.tsx`.
5. `shopping-hero.tsx`.
6. The page client, `useListView()`, the sticky "Finish trip", tokens in the
   banners, pending trips, add form, finish dialog and queue banner;
   `/shopping/trips`.
7. Checks, a real-app run, the code map, the whole-branch review, the PR.

## Review Focus

1. The offline queue and ticks behave as before in both views (a tile uses
   the same `useSetLineChecked()` and `lineTickIds()` as the row).
2. A partner's tick can never be changed from a tile.
3. `/shopping/trips` checks the session and filters by the household.
