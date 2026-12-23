# Auth and route protection

Paths are relative to the repository root.

- `src/lib/auth.ts`: `authConfig` (Google provider, reads `GOOGLE_CLIENT_*`;
  JWT sessions, with `PrismaAdapter` storing users and OAuth accounts) and
  `getAuthSession()`, the one session helper → `src/app/api/auth/[...nextauth]/route.ts`
  → sign-in page `src/app/auth/signin/page.tsx`. `getAuthSession()` returns
  `null` for a session without `user.id` or `user.householdId`, because owner
  filters use it and Prisma reads `householdId: undefined` as no filter, and
  for an email `ALLOWED_EMAILS` no longer lists (revocation on the next
  request).
- Household join: the `jwt` callback gives a token without a household one
  through `resolveHouseholdId()` (`src/lib/household.ts`): the user row's
  `householdId`, or an allowed row joins the only `Household` row; an unlisted
  row never joins. Until the client saves the token (on its next
  `/api/auth/session` fetch) each request repeats that user-row read, and a
  database error there makes next-auth clear the cookie (signed out).
- Allowlist: `isAllowedEmail()` (`src/lib/allowlist.ts`) reads
  `ALLOWED_EMAILS` on every call; unset or empty refuses everyone. The
  `signIn` callback refuses unlisted accounts before the adapter creates a
  row; `pages.error` is the sign-in page, which shows
  `signInErrorMessage()` (`src/lib/sign-in-error.ts`) for `?error=`.
- Client-side, the landing page's `AuthRedirect`
  (`src/components/auth-redirect.tsx`) sends a session with a `user` on to
  `/dashboard`, and the sign-in page sends it to the safe `callbackUrl`.
  Decide on `session?.user`, never on `status === 'authenticated'`: the
  `session` callback strips `user` from a revoked session, and
  `useSession()` still calls a user-less session "authenticated", so a status
  check loops between `/dashboard` and `/` (household spec, "Revocation").
- Redirect targets from user input go through `toSafeCallbackPath()`
  (`src/lib/callback-url.ts`), which keeps only same-origin paths; the sign-in
  page uses it for `callbackUrl`.
- Protection is per route, by decision, with no middleware
  (`docs/superpowers/specs/2026-11-10-auth-guards-design.md`): every
  `src/app/api/**/route.ts` calls `getAuthSession()` and returns 401 itself;
  server pages call it too. Signed out: `/accounts`, `/transactions`,
  `/transactions/[id]`, `/transfers/[id]/edit` and the edit pages and modals → `redirect('/auth/signin')`; `/dashboard` →
  `redirect('/')`; `/accounts/[id]` → `notFound()`; the full
  `/transactions/new` page → the sign-in page with a `callbackUrl` back to
  it (`signInReturningTo()`, `src/lib/callback-url.ts`), since the iPhone's
  "Add expense" shortcut opens it in Safari, signed out the first time;
  `/accounts/new` and the two modals have no check, their APIs 401.
  Home's page calls it once and passes data down.
- A middleware would have to live in `src/middleware.ts` (a root
  `middleware.ts` is never compiled with `src/app`); see `docs/auth.md`.
  next-auth is on 4.24.15, the version the middleware needed first.
- Sign-in states: `src/components/auth/signin-states.tsx` holds
  `GoogleLogo()` (the button's "G", `aria-hidden`), `SignInLoading()` (also
  the page's `Suspense` fallback) and `SignInRedirecting()`, whose text is
  a `role="status"` paragraph with the spinner hidden. The sign-in page
  (`src/app/auth/signin/page.tsx`) imports them; their test is
  `src/tests/components/signin-states.test.ts`, and component tests can
  live in `src/tests/components/`.
