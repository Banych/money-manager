# Shopping list page — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The `/shopping` page: the household's list grouped by category,
adding an item with kind suggestions, ticking and unticking, deleting, a 15 s
refresh while the page is open, and a navigation entry.

**Architecture:** A server page (`src/app/shopping/page.tsx`) reads the list
and categories with the PR 1 helpers and hands them to a client component.
Pure display and input helpers live in `src/lib/shopping/list-view.ts`, the
fetch wrappers and React Query keys in `src/lib/shopping/client.ts`, the
hooks in `src/hooks/useShoppingList.ts`, the components in
`src/components/shopping/`. Vitest runs in `node` with `.ts` tests only, so
everything with logic is a pure function or fetch wrapper with its own test;
components are checked by `yarn build`, a server render on `nonprod`, and the
owed browser checks.

**Tech Stack:** Next.js 15 App Router, React Query 5, Tailwind, the app's
shadcn components, sonner toasts, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`
(flows 0–2). Builds on PR 1 (`feat/shopping-schema-list-api`), whose plan is
`docs/superpowers/plans/2026-12-04-shopping-schema-and-list-api.md`.

## Global Constraints

- Phone first: controls at least 44px tall (`h-11`), the decimal keypad for
  quantities (`inputMode="decimal"`), a comma accepted as the decimal point.
- The list refreshes every 15 s while the page is visible (React Query
  `refetchInterval: 15_000`; hidden tabs do not poll by default) and on
  returning to the app (the client's `refetchOnWindowFocus: 'always'`).
- People are shown with `authorName()` as the API already sends them; "you"
  is decided by `session.user.id` against `checkedById`.
- Unticking is offered only on your own tick; the partner's tick shows who
  made it (PR 1 ruling).
- Items without a category are shown last under "Other items".
- Server pages call `getAuthSession()`; signed out → `redirect('/auth/signin')`
  (as `/transactions`).
- No landing-page or sign-in-page copy yet: the feature ships to the family
  with the trip and receipt PR (CLAUDE.md: "Add a feature to them when it
  ships").

## Review Focus

1. **A quantity typed as "1,5"** must be 1.5, and "1.2345" refused before
   sending → Task 1 `parseQuantityInput` tests.
2. **The partner's tick** must not show an untick control that silently does
   nothing → Task 1 `canUntick` test.
3. **A failed add** (network, 4xx) must keep what was typed and show the
   server's message → Task 3 `throws the server's error message` test.
4. **Suggestions for text with `%`** must be requested URL-encoded → Task 3
   `encodes q` test.
5. **An empty list** must say what to do next, not render blank → Task 4
   (empty state, checked in the server render).

---

### Task 1: List view helpers

**Files:** Create `src/lib/shopping/list-view.ts`; Test
`src/tests/lib/shopping/list-view.test.ts`.

**Produces:**
`groupShoppingList(items: ShoppingListItemJson[]): { key: string; label: string; items: ShoppingListItemJson[] }[]`
(keeps the API's order; key = category id or `'none'`; label "Other items"
for none, last); `parseQuantityInput(text: string): number | undefined`
(undefined when empty, `NaN` when not a positive number with at most 3
decimals; comma as point; spaces ignored);
`formatQuantity(quantity: number | null, unit: QuantityUnit | null): string | null`
("1.5 kg", "500 g", "2 L", "250 ml", "3 pcs"; up to 3 decimals, no trailing
zeros); `UNIT_OPTIONS: { value: QuantityUnit; label: string }[]` (kg, g, L,
ml, pcs); `canUntick(item, userId): boolean` (ticked by that user).

- [ ] Failing tests for each (including "1,5" → 1.5, "0" → NaN, "1.2345" →
      NaN, "" → undefined, groups in API order with "Other items" last,
      `formatQuantity(0.125, 'KG')` → "0.125 kg", `formatQuantity(null, null)`
      → null); run → FAIL; implement; run → PASS; commit
      `feat(shopping): add list view helpers`.

### Task 2: Categories read shared by page and route

**Files:** Modify `src/lib/queries/shopping.ts`,
`src/app/api/shopping/categories/route.ts`; Test
`src/tests/lib/queries/shopping.test.ts`,
`src/tests/api/shopping.lookups.route.test.ts` (unchanged assertions).

**Produces:** `getProductCategories(householdId: string): Promise<ProductCategoryJson[]>`,
`ProductCategoryJson = { id: string; name: string; sortOrder: number }`, the
same query the route runs today; the route calls it.

- [ ] Failing test for `getProductCategories` (query shape); implement;
      route uses it; both test files pass; commit
      `refactor(shopping): share the categories read`.

### Task 3: Fetch wrappers and query keys

**Files:** Create `src/lib/shopping/client.ts`, `src/hooks/useShoppingList.ts`;
Test `src/tests/lib/shopping/client.test.ts`.

**Produces:** `shoppingKeys` (`all: ['shopping']`, `list()`, `categories()`,
`kinds(q)`); `ShoppingRequestError extends Error` with `status: number`;
`fetchShoppingList()`, `addListItem(data: CreateListItemData)`,
`setItemChecked(id: string, checked: boolean)`, `deleteListItem(id: string)`,
`fetchCategories()`, `fetchKindSuggestions(q: string)`. Each throws
`ShoppingRequestError(body.error ?? 'Request failed', status)` on a non-OK
answer. Hooks (no unit tests; React): `useShoppingList(initialData)`
(`refetchInterval: 15_000`), `useProductCategories(initialData)`,
`useKindSuggestions(q)` (enabled when `q.trim()` is non-empty,
`staleTime` 30 s), `useAddListItem()`, `useSetItemChecked()` (optimistic:
sets `checkedAt`/`checkedById` in the cached list, rolls back on error,
invalidates `list()` when settled), `useDeleteListItem()` (optimistic
removal, rollback, invalidate). Errors show `toast.error(error.message)`.

- [ ] Failing tests with `vi.stubGlobal('fetch', …)`: each wrapper's URL,
      method and JSON body; `encodes q` (`'a%b'` → `/api/shopping/kinds?q=a%25b`);
      `throws the server's error message` (409 `{ error: 'Already bought' }`
      → `ShoppingRequestError` with that message and status 409); 204 on
      delete resolves; keys nest under `['shopping']`. Run → FAIL; implement;
      PASS; commit `feat(shopping): add list fetchers and hooks`.

### Task 4: Page, components, navigation

**Files:** Create `src/app/shopping/page.tsx`,
`src/components/shopping/shopping-page-client.tsx`,
`src/components/shopping/add-list-item-form.tsx`,
`src/components/shopping/shopping-list-row.tsx`; Modify
`src/components/navigation.tsx`, `src/components/mobile-nav.tsx`.

- Page: session → `redirect('/auth/signin')`; `getShoppingList` and
  `getProductCategories` in parallel; renders the client with both.
- Add form: a kind text input (44px, autocomplete off) with up to 10
  suggestions below it as buttons; picking one sends `kindId`; typing a new
  name sends `kindName` and shows a category select (optional). "More"
  reveals quantity (decimal keypad) + unit select and a note. Submit
  disabled while empty or pending; on success the inputs clear and focus
  returns to the kind input; on error the inputs stay and a toast shows the
  message. Enter submits.
- Row: a 44px tick button (`aria-pressed`), kind name (and product brand/name
  when set), quantity, note, "added by X"; ticked rows struck through with
  "✓ X"; untick only when `canUntick`; a delete icon button (`aria-label`).
- Groups: `groupShoppingList` sections with headings; an `EmptyState`
  ("Nothing on the list" / "Add what you need below or above") when empty.
- Navigation: a "Shopping" link (lucide `ShoppingCart`) in the top bar and
  the bottom bar (bottom grid becomes 6 columns).
- [ ] Implement; `yarn type-check` and `yarn lint` exit 0; commit
      `feat(shopping): add the shopping list page`.

### Task 5: Verify, real target, docs

- [ ] `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test` in
      parallel; then `yarn build` alone; counts and exit codes in the ledger.
- [ ] Real target on `nonprod` (no browser on the phone): `yarn dev`
      started by a script that reads `.env` itself (never a secret on a
      command line); with a minted session cookie, `GET /shopping` answers
      200 and its HTML holds the section headings and an item added through
      the API; signed out it redirects to `/auth/signin`; clean up.
- [ ] `docs/browser-checks.md` gains the owed phone checks for this page
      (tick, untick, add with suggestions, keypad, the 15 s refresh between
      two phones). CLAUDE.md code map: the page, components, hooks.
- [ ] Whole-branch review (`task-reviewer-capable`) with the tamper check;
      fix and re-review until it approves with no findings.
