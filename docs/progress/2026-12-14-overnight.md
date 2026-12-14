# Overnight report, 2026-12-14

Night `20261214-100631-821dae8f`, two items, cap $60. Ran from the main
checkout on the phone (Pocket Shell). Both items are settled: one parked
for your call, one done as a draft docs PR.

## Waiting for you

1. **The month tap on Report and Home is a real bug, not a flaky test**
   (parked, not fixed). `e2e/loading-feedback.spec.ts:41`, "a month tap
   dims the report until the month lands", fails because the app does: a
   tap on a link that changes only the search part (`?month=`,
   `?currency=`) sometimes never lands. The server's answer arrives whole,
   with no error anywhere, but Next 15.5.29's client router never commits
   it: the URL stays, the region stays dimmed. It passed last night because
   December then had one currency; with EUR and UAH entries the report shows
   currency chips, and it fails most taps. Each fix is your call:
   - **Drop `loading.tsx` on `/reports` and `/dashboard`** (12 of 12
     taps landed without the report's one). Removes PR 230's report outline
     and its check in `e2e/loading-shapes.spec.ts`; a pending pulse on the
     tab links could replace the outline. Removing a test is not allowed
     overnight, so this waited.
   - **Next 16** (a major upgrade; by hand, per `CLAUDE.md`). Not tried.
   - **Full page loads** for the month and currency links (`<a>` rather
     than `Link`): always lands, loses the pending pulse and soft
     navigation.
     Recommendation: the first, if the report outline is not worth a broken
     tap; check Next 16 later.
2. **Pick the UI finishing pass** (PR 235, draft): six small PRs in a
   suggested order and seven calls to make first. Nothing is built.
3. **Remove `crossSessionInbound` from `~/.claude/settings.json`** if you
   set it to hold for the night (the overnight skill's new step):
   `jq 'del(.crossSessionInbound)' ~/.claude/settings.json > /tmp/settings.json && mv /tmp/settings.json ~/.claude/settings.json`
4. **Still uncommitted in `~/.claude`** from before the night: the
   overnight skill's new finding and step about that key (`FINDINGS.md`,
   `SKILL.md`; tests 146/146), plus the key's removal from
   `settings.json`. The night cannot write there.

## The month tap: evidence

Taps of "Previous month" on `/reports` unless noted, 6 to 12 each, server
rebuilt per variant, on `next start` against `nonprod`:

| Variant                                                   | Landed                  |
| --------------------------------------------------------- | ----------------------- |
| master code, December (two currencies, chips shown)       | 2/8, 3/8, 2/6, 2/6, 1/6 |
| master code, starting on October (one currency, no chips) | 6/6                     |
| Home's currency chip (`/dashboard`)                       | 5/6                     |
| no `reports/loading.tsx`                                  | **12/12**               |
| the outline as `<Suspense>` inside the page instead       | 9/12                    |
| pending marker not reporting to the region                | 7/8                     |
| plain `Link`, no `useLinkStatus()`                        | 5/8                     |
| prefetch requests blocked                                 | 5/8 (3/8 not blocked)   |
| `tz` cookie preset                                        | 4/8 (3/8 without)       |
| `experimental.clientSegmentCache`                         | 4/12                    |
| chips hidden in December                                  | 8/12                    |

Seen on a failing tap: the RSC answer complete (15,044 bytes, as on a
passing one), no request pending, no chunk loading, no console or page
error; the URL unchanged, `PendingRegion` still `aria-busy`, the link
still `data-link-pending`. Next's `serverPatchReducer` discard branch
(`newTree === null`), instrumented in both of its built copies, never
ran. Where inside Next it drops the navigation is not pinned. Every
temporary change (Next's files, `next.config.ts`, the components, the
spec) was put back; `git status` was clean after.

The last full end-to-end runs: 28 passed, 1 failed (this test), 3.1 to
3.2 minutes.

## The stack

Only one PR, a docs one; nothing to merge in order.

- **PR 235, `docs/ui-finishing-pass` (draft):** `docs/superpowers/specs/2026-12-14-ui-finishing-pass.md`.
  Three read-only reviews (Opus; visual design, phone UX and copy,
  accessibility) of 11 screens at Pixel 7 size, light and dark (44
  screenshots from a throwaway Playwright spec, deleted after; 22 passed).
  The proposals, the calls they need, and the tests each one changes.
  Proof: `yarn run format:check` exit 0; `task-reviewer-capable` (Opus)
  asked for changes twice (two titles proposed for one function, three
  overstated code claims, tests the proposals change not named, test lines
  under the wrong PR), then approved `1f7ec87`. Contrast ratios are the
  accessibility review's, computed from the tokens, not re-measured.
  Look at: the order of the six PRs, and the "Needs your call" list.
  Mockups: https://claude.ai/artifact/LeZce9FfovGc4nHpc9Khxh (private).

## How the night ran

- No permission prompt reached auto mode's fallback; no ALERT line in the
  ledger.
- Ordinary work the overnight lists refused (entries for the allow-list):
  `unzip`; `yarn test:e2e`, `yarn build`, `yarn prettier --write`
  (fine as `yarn run …`, and `yarn run format` for the whole tree);
  `base64` (so the artifact has drawn mockups, not screenshots);
  `git ls-remote`; `awk` and `prettier --check` inside a reviewer;
  `WebFetch` (the web-design-guidelines skill could not fetch its rule
  list, so that review ran it from memory).
- Spend: not measured here; the band shows the estimate.
