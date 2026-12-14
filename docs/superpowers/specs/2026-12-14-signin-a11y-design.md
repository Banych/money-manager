# Sign-in page: hidden Google logo and announced spinner states

Date: 2026-12-14. Status: **self-approved overnight (Opus review APPROVED 2026-12-14, review
fixes applied)**.
Lane: full, overnight. Branch `claude/night2-signin-a11y`.

## Goal

On `/auth/signin`, a screen reader should read the sign-in button as
"Continue with Google" with no unnamed graphic inside it, and should be told
when the page is loading or redirecting. No visible change.

## Current state (`src/app/auth/signin/page.tsx`)

- Lines 130–150: the Google "G" is an inline `<svg>` inside the button with
  no `aria-hidden`, no `role` and no title. Chrome can expose it as an
  unnamed graphic beside the button's text.
- Lines 51–64: while `useSession()` loads, a card with a spinner `<div>`
  (line 57, `border-primary`) and `<p>Loading...</p>` (line 59). Nothing marks
  it as a status.
- Lines 184–197: `LoadingFallback`, the `Suspense` fallback, repeats that
  markup exactly. The page is `force-static` and `SignInContent` calls
  `useSearchParams()`, so this fallback is what the prerendered HTML holds
  (to be confirmed by the browser check below).
- Lines 66–81: with a session user, the same card with a `border-income`
  spinner and "Redirecting...", also unmarked.
- The spinners are empty `<div>`s drawn by a border: purely visual. An empty
  div has no accessible content, so hiding it changes nothing for a screen
  reader today; it is hidden anyway so the status region holds only its text.

## Design

New file `src/components/auth/signin-states.tsx` (no hooks, no `'use client'`
needed; the client page imports it), exporting:

- `GoogleLogo()`: the same `<svg>` and four paths, plus
  `aria-hidden="true"` and `focusable="false"` (the latter keeps the old
  Edge/IE habit of tabbing into an SVG out; harmless elsewhere).
- `SignInLoading()` and `SignInRedirecting()`: both render a private
  `StatusCard` with the existing wrapper, `Card` and `CardContent` classes.
  The spinner `<div>` gets `aria-hidden="true"`; the text `<p>` gets
  `role="status"` (implicit `aria-live="polite"` and `aria-atomic="true"`, so
  no extra attributes). Spinner classes are kept as two full literal strings
  (`… border-primary`, `… border-income`) so Tailwind still finds them.

The page uses `<GoogleLogo />` in the button, `<SignInLoading />` for both
the `status === 'loading'` branch and the `Suspense` fallback
(`LoadingFallback` is deleted), and `<SignInRedirecting />` for the signed-in
branch. Classes, text and element structure stay as they are; only the
attributes above are added.

### Making the component test possible

`vitest.config.mts` runs `environment: 'node'` over `src/tests/**/*.test.ts`,
and no `@testing-library` or `jsdom` is installed (none is added). The tests
render with `renderToStaticMarkup` from `react-dom/server` and
`createElement`, from a `.test.ts` file.

Probe, 2026-12-14 (Vitest 4.1.12 on Vite 8.3.8, which transforms with oxc):
a `.test.ts` importing a `.tsx` component under the current config fails to
load: "Failed to parse source for import analysis because the content
contains invalid JS syntax. If you use tsconfig.json, make sure to not set
jsx to preserve." (`tsconfig.json` has `"jsx": "preserve"`, which Next needs).
The same probe with a copy of the config plus
`oxc: { jsx: { runtime: 'automatic' } }` passed (1 file, 1 test), also when
the component imported `@/components/ui/card`; the whole suite under that
copy ran 123 other files, 1399 tests, all passing. So the config gains that
one line. This is also what CLAUDE.md's "Vitest cannot load a JSX file
(`icon.tsx`)" was about; that note changes with this PR.

The new component file `src/components/auth/signin-states.tsx` is added to
CLAUDE.md's code map under "Auth and route protection" in the docs task,
and the note there says component tests can live in
`src/tests/components/`.

## Testing

- `src/tests/components/signin-states.test.ts`: the logo renders an `<svg>`
  with `aria-hidden="true"` and `focusable="false"` and its class and four
  paths; each state renders exactly one `role="status"`, on the `<p>` holding
  its text, and its spinner with `aria-hidden="true"` and its border colour.
  The asserted markup pins the visible output (classes and text).
- The existing suite still passes under the changed config.
- Browser check (the lead, not an implementer), on `next start` at port 3100
  after `yarn run build`, signed out. An accessibility snapshot of
  `http://localhost:3100/auth/signin` (Playwright
  `page.locator('body').ariaSnapshot()`) shows
  `button "Continue with Google"` with no `img` or other unnamed graphic node
  under it. The same snapshot on `master` first is required, not optional:
  Playwright maps an SVG to role `img` and skips `aria-hidden` nodes, so
  only the before run proves the difference.
- Also in the browser check: in the same browser session, the text of
  `page.request.get('/auth/signin')` holds `role="status"` with
  "Loading...", or a snapshot in a JavaScript-off context shows it; this
  confirms the fallback is in the prerendered page (no `curl`: it is refused
  tonight). The redirecting state needs a signed-in session and is covered
  by the component test only.
- If the Playwright MCP tools are absent, the browser check is not run and
  the item is parked (they are absent tonight).

## Out of scope

Everything else on the page: the "Signing in..." spinner inside the button
(its text already names the state), the lucide icons in the header and the
feature list (lucide-react 0.577.0 sets `aria-hidden="true"` by default when
an icon has no children and no accessibility prop,
`node_modules/lucide-react/dist/esm/Icon.js` line 33, confirmed with grep, so
the page's icons are already hidden), the error
paragraph (`role="alert"` already), copy and layout.

## Risks

- A live region inserted together with its text is not announced by every
  screen reader (several announce only changes to a region already present).
  Here the region mounts with its text, so some readers will only find it on
  browsing, not hear it. Still an improvement (the text is now a named
  status); making it reliable would mean one persistent region whose text
  changes, which is a larger restructure of the page, not taken.
- The config change makes every `.tsx` loadable in tests through oxc's
  automatic runtime; a component that relies on `jsx: preserve` behaviour in
  tests does not exist today (no test imports a `.tsx`).
- Prettier's Tailwind plugin may reorder a `className`; the test asserts the
  exact class strings, so a reorder shows as a failing test, not a silent
  visual change.
