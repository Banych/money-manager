# Linting and formatting

How this repository lints, formats and type-checks, and the traps found along
the way. The config files are the source of truth: this page points at them
and explains them rather than copying them, since copies here went stale
(until 2026-12-10 this page showed `semi: false`, no Tailwind plugin and an
old ESLint config).

## The pieces

| Tool                                          | Config                                               | Run it with                        |
| --------------------------------------------- | ---------------------------------------------------- | ---------------------------------- |
| ESLint 9 (flat config)                        | `eslint.config.mjs`                                  | `yarn lint`, `yarn lint:fix`       |
| Prettier 3 with `prettier-plugin-tailwindcss` | `.prettierrc`, `.prettierignore`                     | `yarn format`, `yarn format:check` |
| TypeScript                                    | `tsconfig.json`                                      | `yarn type-check`                  |
| Husky and lint-staged                         | `.husky/pre-commit`, `lint-staged` in `package.json` | every `git commit`                 |

Versions are whatever `package.json` and `yarn.lock` hold. `yarn validate`
chains lint, the formatting check and the type check; run the three on their
own, in parallel, when you want each one's result.

## ESLint

`eslint.config.mjs` wraps the classic configs in `FlatCompat`:
`eslint:recommended`, `plugin:@next/next/recommended`,
`next/core-web-vitals`, `next/typescript`, `plugin:react/recommended` and
`plugin:react-hooks/recommended`, then `eslint-config-prettier` (last, so it
turns off every formatting rule), then the project's own rules:

- `no-console` is a warning, not an error (two `console.error` calls in route
  and page error paths show as warnings).
- Unused variables are errors unless they start with `_`.
- `no-explicit-any` is a warning; `no-img-element` and
  `no-html-link-for-pages` are errors.

It ignores `src/generated/` (the Prisma client), build output and the
`*.config.*` files. `eslint-plugin-css`, `eslint-plugin-prettier` and
`eslint-plugin-react-refresh` are installed but not loaded, so bumping them
cannot change lint results.

`yarn lint` is `next lint`, which lints `src/` (not `e2e/` or
`scripts/`). `next lint` is deprecated since Next.js 15.5 and removed in 16;
switch `lint` and `lint:fix` to `eslint .` before upgrading to 16.

## Prettier

`.prettierrc`: single quotes, semicolons, trailing commas where ES5 allows
them, 2 spaces, 80 columns, LF line endings, one JSX attribute per line, and
the Tailwind plugin.

- **Tailwind class order:** `prettier-plugin-tailwindcss` sorts the classes in
  `className` attributes. Tailwind v4 has no `tailwind.config`, so
  `tailwindStylesheet` points the plugin at `src/app/globals.css`, the CSS
  entry with the theme. Without it, the theme's own classes (`bg-shopping`,
  `text-link`) sort as unknown and go first. Strings passed to `cn()` or
  `cva()` are not sorted (no `tailwindFunctions` is set).
- **Bumping the plugin:** plugin 0.8 crashed on prettier 3.5 ("e.charAt is not
  a function"), so the plugin and prettier move together. A bump that changes
  the sort order needs `yarn format` over the tree in the same PR, or CI's
  formatting check fails. Keep the bump, prettier's own reformat and the class
  re-sort in separate commits (PR 203 did, 2026-12-10).
- `.prettierignore` skips build output, `src/generated/`, env files, the
  worktrees under `.claude/worktrees/` and the end-to-end run output.

## Pre-commit hook

`.husky/pre-commit` runs `yarn lint-staged`. lint-staged then runs, on the
staged files only:

- `*.{js,jsx,ts,tsx}`: `yarn eslint --fix`, then `yarn prettier --write`;
- `*.{json,css,scss,md}`: `yarn prettier --write`.

The commands start with `yarn` so that a commit in a git worktree runs the
worktree's own ESLint and Prettier. Worktrees live inside the main checkout,
and without `yarn` lint-staged finds the main checkout's binaries first: the
`@rushstack/eslint-patch` that `eslint-config-next` loads then fails with "the
calling module was not recognized". For the same reason, don't add
`package.json` scripts named `eslint` or `prettier`: `yarn eslint` would run
the script instead of the tool.

## VS Code

`.vscode/settings.json` (committed) formats on save with Prettier, runs
ESLint's fixes and organises imports on save. `.vscode/extensions.json`
recommends the Prettier, ESLint and TypeScript extensions.

## CI

The workflow is `.github/workflows/code-quality.yml`; read it there rather
than from a copy here. Its `quality` job runs on pushes to `master` and on PRs
into it, with the Node version from `.nvmrc`, and runs the type check, ESLint,
the Prettier check, the unit tests and `yarn build`.

## Troubleshooting

- **The hook does nothing:** `git config core.hooksPath` should print
  `.husky/_` (`yarn install` sets it through the `prepare` script).
- **ESLint fails in a worktree with "the calling module was not
  recognized":** the worktree has no `node_modules` of its own, or a command
  ran without `yarn`. See "Pre-commit hook".
- **`format:check` fails right after a dependency bump:** the new Prettier or
  plugin formats differently; run `yarn format` and commit the result on its
  own.
- **What config applies to a file:** `yarn eslint --print-config <file>` and
  `yarn prettier --find-config-path <file>`.
