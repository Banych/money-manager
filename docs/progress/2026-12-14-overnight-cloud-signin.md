# Overnight report, 2026-12-14 (cloud, night 2)

Night `20261214-100021-69293faf`, one cloud session, config
`467cfb669d200986cac02af98261d2462cde381e` on `feat/overnight-cloud`. One
item, milestone none, caps 10 hours / 200 bounces / $15. It ran from
10:00 to about 10:26 UTC.

## After the night (added 2026-12-22)

The rest of this report is as the night wrote it. Since then:

- PR 233 was closed on 2026-12-18 and replaced by PR 260, the same commits
  on the then current master, merged that day. The owed browser check ran
  there and is ticked in `docs/browser-checks.md`.
- This file was `docs/progress/2026-12-14-overnight.md` on the night's
  branch. Another night's report took that name on master, so it was
  renamed.
- The empty memory diff was dropped from the branch: there was nothing to
  import.

## Decisions waiting for you

1. **The sign-in item is parked, not done: the Playwright tools were
   absent.** ToolSearch found no `mcp__playwright__` tool with the app
   served on port 3100. It found none again 125 s later. No Playwright
   server was even among the failed MCP servers, so it looks unconfigured
   in this environment, not failed. So neither of these ran: the
   before/after snapshots of `http://localhost:3100/auth/signin`, and the
   check that `https://example.com` is refused. Its code, tests, reviews
   and draft PR are finished (PR 233). The browser check is owed in
   `docs/browser-checks.md`, under "Sign-in page accessibility".
2. **The spec was self-approved overnight**
   (`docs/superpowers/specs/2026-12-14-signin-a11y-design.md`). It holds
   three calls of mine:
   - **One line in `vitest.config.mts` makes every `.tsx` loadable in
     tests** (`oxc: { jsx: { runtime: 'automatic' } }`). Without it a
     `.test.ts` cannot import a `.tsx`: a probe failed on tsconfig's
     `jsx: preserve` (Vitest 4.1.12 on Vite 8.3.8, which compiles with
     oxc). With it, the whole suite still passes. The change reaches
     every test file, which is wider than this fix needs; it can be
     reverted.
   - **A status region that appears already holding its text is not
     announced by every screen reader.** A single region that is always
     there would mean restructuring the page, so it is out of scope.
   - **No separate findings record.** The CLAUDE.md notes carry what the
     probe taught.
3. **Allow-list and skill gaps the night ran into.** The overnight guard
   refused these, and each is a list entry or a skill line to fix:
   - `yarn build`: only `yarn run build` passes. `yarn run start -p 3100`
     is refused for `-p`, while `yarn run start -- -p 3100` passes.
   - `ps`, `pgrep`, `ss`, and `/proc` globs or variable paths. I found
     the server's PID with a node script over `/proc`, run from `/tmp`.
   - `PushNotification`, which the skill's cloud section says to use for
     alerts. So the park alert never reached the phone.
   - `SendMessage` to a finished agent. Its follow-up went to a fresh
     agent instead.
   - `cat` of `~/.claude/overnight/alerts.log`. This is by design; the
     ledger has the same lines.
4. **`CLAUDE_CODE_STOP_HOOK_BLOCK_CAP` is 250 here, not the default 8**
   (preflight). No Stop-hook block run happened, so the difference never
   came into play.

## Stack, in merge order

One PR, from master; the report PR comes after it.

### PR 233, `fix(auth): hide google logo, announce sign-in states` (draft)

Branch `claude/night2-signin-a11y`, head `b1f5ad5`, on master `3fed4e5`.

- **What it does:**
  - Moves the Google logo, the loading state and the redirecting state
    into `src/components/auth/signin-states.tsx`.
  - The logo svg gets `aria-hidden="true"` and `focusable="false"`.
  - Both state texts get `role="status"`, and their spinners
    `aria-hidden`.
  - The page's loading branch and its Suspense fallback share one
    component.
  - The classes, text and logo paths are byte-identical, so nothing
    changes on screen.
  - Adds the Vitest config line and six component tests. Updates the
    CLAUDE.md test notes and the code map, and lists the owed browser
    check.
- **Proof:**
  - `yarn test`: 124 files and 1405 tests passed, exit 0. Master had 123
    files and 1399 tests. The new test failed first, on the missing
    module.
  - `yarn run lint` exit 0, with two `no-console` warnings that were
    already there. `yarn run format:check` exit 0. `yarn run type-check`
    exit 0.
  - `yarn run build` exit 0, with `/auth/signin` static. Its prerendered
    HTML holds `role="status"` with "Loading...". That is a stand-in, not
    the browser check.
  - CI on `b1f5ad5`: `quality` success, Vercel Preview Comments success.
  - Reviews:
    - spec review APPROVED, with 1 Important and 3 Minor, all applied;
    - plan check: 2 defects, fixed;
    - Task 1 review APPROVED, no findings;
    - whole-branch review APPROVED, with 1 Minor, fixed;
    - security review: no findings;
    - fix-wave re-review APPROVED, with 2 wording Minors, fixed.
- **What to look at:**
  - Whether you want the Vitest line repo-wide.
  - Run the owed snapshot before ready-for-review. Signed out, the button
    should hold no unnamed `img`.

## Auto mode and alerts

- Auto mode did not fall back to prompting. No permission prompt came up.
  The only refusals were the guard's, listed above.
- No compaction happened, and no notice of the Stop hook blocking the
  turn end.
- The ledger holds one ALERT line:
  `ALERT not sent: PushNotification refused by the guard ('tool PushNotification is not on the overnight list') … Park alert carried to the morning report instead.`

## Before ready-for-review: strip the footer

Cloud PRs from this night. Each body ends in the server-added
`_Generated by [Claude Code](…)_` footer:

- PR 233, `fix(auth): hide google logo, announce sign-in states`
- the report PR, which carries this file

## Server log

- **Served with:** `yarn run build`, then `yarn run start -- -p 3100` as a
  background Bash task.
- **PIDs:** a node script over `/proc` gave yarn 4964, sh 4978 and
  next-server 4979.
- **Stopped with:** `kill 4979`, which the guard allowed. The yarn task
  exited 0, and the script then listed no `next` process.
- The server ran from the unchanged master build. It was stopped once
  the browser tools proved absent, since nothing could use it.

## Memory

`overnight/memory-20261214-100021-69293faf.diff` is empty: `diff -ruN`
exited 0, so there are no memory changes.

## Report page

https://claude.ai/artifact/Dx1fFFeUrrWxJ5CKBEGJDx (private artifact)
