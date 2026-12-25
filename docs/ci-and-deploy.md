# CI, merging, Dependabot and Vercel

## CI, merging and Dependabot

CI
(`.github/workflows/code-quality.yml`, the job named `quality`, on pushes to
`master` and PRs into it, Node from `.nvmrc`: 22, matching Vercel's `22.x`) runs
the frozen install, `tsc`, lint, Prettier, the tests and `yarn build` (with
placeholder env values and no secrets; the build opens no database connection).
`quality` is a required check on `master`, with branches required to be up to
date (`gh pr update-branch <n>` for one that is behind). Waiting for it: `gh pr checks <n> --watch` can exit 0 while the
newest commit's `quality` run is still queued, listing only Vercel, and
`--required` answered "no required checks reported" (2026-12-01, PR 89); find
the run with `gh run list --branch <branch>` and `gh run watch <id>
--exit-status`, then check that `gh pr view <n> --json mergeStateStatus` says
`CLEAN`. `gh run watch` also exits 1 when GitHub's API answers 502 while it
fetches annotations, with the run still going (2026-12-02, PR 97); before
reading an exit 1 as a failed run, check `gh run view <id> --json
status,conclusion` and watch again. A push to a branch
without a PR runs no CI, and neither does retargeting a PR to `master`: push a
commit, or close and reopen it, to get a run. Stacked PRs (GitHub's stacks, a
preview; the shopping list went in as one, PRs 117–124 on 2026-12-04) behave
differently: `quality` ran on every PR in the stack, despite the workflow's
`branches: [master]` filter, and `gh pr merge` refuses them ("must be
merged using the asynchronous merge REST API"). Merge from the bottom, each
with `gh api -X PUT repos/Banych/money-manager/pulls/<n>/merge-async -H
'X-GitHub-Api-Version: 2026-03-10' -f merge_method=merge -f sha=<sha>`, where
`<sha>` is the PR's current `headRefOid`, read once its `quality` run on
that head is green. Then poll `…/merge-async/<uuid>` (same header) until
`merged`; it still makes a merge commit. GitHub then rebases the next PR
onto `master`, which pushes new commits, so `quality` runs again; wait for
`CLEAN` before merging that one. Only the commands with the header were run.
`gh` appends a "hint:" block to some output when stderr is merged in, which
breaks parsing it as JSON; send stderr to `/dev/null`. Vercel (project
`money-manager`) deploys a preview for each PR and comments on it.
Dependabot (`.github/dependabot.yml`) opens grouped npm minor and patch updates
weekly and GitHub Actions updates monthly, each held back by a cooldown after
release; npm majors are ignored there and done by hand. Security updates are a
repository setting (on since 2026-11-12) and skip the schedule, the cooldown
and that major ignore: the first run (2026-11-12, right after the config
merged, not on the Monday) opened zod 3 → 4 as a security update.
Bring a Dependabot PR that is behind up to date with an `@dependabot rebase`
comment, not `gh pr update-branch`: Dependabot stops rebasing a PR once someone
else pushes to it.
Every Dependabot PR edits `yarn.lock`, so with up-to-date branches required
each merge puts the rest behind: merge them one at a time, rebasing each
(about 5 minutes a PR with CI; 2026-12-05, 10 PRs). Read the title again
after a rebase: Dependabot re-resolves the version, and the setup-node PR
went from "4 to 7" to "4 to 6" (PR 63). A Radix group update can move the
dialog to a newer `@radix-ui/react-dismissable-layer` than the select and
popover ask for; two versions do not share their open layers, so Escape or a
tap outside a calendar or select closes the entry form too (PR 266,
2026-12-23, green in CI). `src/tests/radix-layers.test.ts` fails on a second
version: leave such a PR until the rest of Radix catches up. A rebase can
also close a PR that
fixes an alert as "no longer updatable" while its alert stays open (minimatch, PR 132):
deleting that entry from `yarn.lock` and running `yarn install` gave the
same lockfile change, and the alert closed on merge (PR 137).
Dependabot's PRs come from branches in this repository, so Vercel
builds their previews with the project's Preview variables: the `nonprod`
database and a non-production `NEXTAUTH_SECRET`, but production's Google
client (parked).

## Config and Vercel

- `next.config.ts`: image hosts only, no `experimental` flags.
- `.github/dependabot.yml`: npm and GitHub Actions updates; Dependabot alerts
  and security updates are repository settings, not in the file.
- `eslint.config.mjs`: `FlatCompat` over `eslint:recommended`, Next's configs,
  `react` and `react-hooks`, then `eslint-config-prettier`. The installed
  `eslint-plugin-css`, `eslint-plugin-prettier` and
  `eslint-plugin-react-refresh` are not loaded, so a bump of one of them
  cannot change lint results.
- `package.json` `resolutions` forces Next's PostCSS to 8.5.32: every Next 15
  and Next 16.0–16.2 pin 8.4.31 exactly, which carries security alerts
  (2026-11-14). Next 16.3 is the first to pin a fixed one (8.5.23); drop the
  resolution only when moving to 16.3 or later.
- There is no `vercel.json`: Vercel's build settings live in the dashboard.
  Its Ignored Build Step skips any build whose diff since the last deployed
  commit touches only `*.md`, `docs/` and `.claude/` (`git diff --quiet
${VERCEL_GIT_PREVIOUS_SHA:-HEAD^} HEAD -- . ':(exclude)*.md' …`). So a
  Redeploy of the same commit is always cancelled (observed 2026-11-14); a
  new PR whose newest commit is docs-only gets no preview even when earlier
  commits change code (PR 87, 2026-12-01; probably no previous SHA on a new
  branch, so the step compares against `HEAD^`, unconfirmed), and a
  changed environment variable reaches production only with the next merge
  that touches other files, or a redeploy with that step cleared. The whole
  command, from a cancelled deployment's build log (2026-12-09):

  ```sh
  git diff --quiet ${VERCEL_GIT_PREVIOUS_SHA:-HEAD^} HEAD -- . ':(exclude)*.md' ':(exclude)docs' ':(exclude).claude' && exit 0; exit 1
  ```

  The Vercel connector's `get_project` does not return it;
  `list_deployment_events` on a cancelled deployment prints it. To
  redeploy the same commit, on Vlad's request only:
  `update_project` with `commandForIgnoringBuildStep: null`,
  `create_deployment` (`gitSource` GitHub, `repoId`, `ref: master`, the
  `sha`, `target: production`; READY in about 2 minutes), then
  `update_project` with the command again (done 2026-12-09).

- Vercel's deployment protection is on: a preview URL and a production
  deployment's own URL answer every path (manifest and icons included) with a
  302 to Vercel's login; only the production domain,
  `money-manager-simple.vercel.app`, is public (both seen 2026-12-03). So
  phone checks that fetch without a Vercel login (installing the app) run on
  production. The connector's `list_deployments` takes `projectId:
'money-manager'` and `teamId: 'team_mFpn6Gwcjwn1noNUaWTwUBwb'`; each
  deployment carries `meta.githubCommitSha`.
- After a 502 from `gh pr merge`, check the PR's state before retrying: it can
  have merged anyway (PR 66, 2026-12-02).
- After merging a code change into `master`, check that Vercel deployed the
  merge commit
  (`gh api "repos/Banych/money-manager/deployments?sha=<full sha>"`). The
  GitHub list can be empty for a commit Vercel did deploy, so check an empty
  answer with the Vercel connector's `list_deployments` and that `sha`. A
  docs-only merge gets no GitHub deployment.
  When a code merge has no deployment in either, check githubstatus.com:
  the likely cause is a dropped push webhook (seen twice on 2026-12-02, not
  confirmed). The fix is a production deployment of that commit through the
  connector's `create_deployment` (`gitSource` GitHub with the repository's
  numeric `repoId`, `ref: master`, the `sha`, `target: production`; about a
  minute), only when Vlad explicitly asks for it.
  A dropped push also leaves Dependabot alerts open. After a merge that
  changes `package.json` or `yarn.lock`, GitHub's dependency graph
  (`gh api repos/Banych/money-manager/dependency-graph/sbom`) shows whether
  GitHub saw the push; if it did not, the alert closes only with the next
  lockfile change. Whether a docs-only push refreshes the graph is unknown.
