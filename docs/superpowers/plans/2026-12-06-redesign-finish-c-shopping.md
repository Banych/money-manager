# Redesign finish, PR C: shopping consistency — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every shopping page shares one tab row (with the same counts everywhere), one condensed page heading and the aisle colours, and the small add-to-list, receipt, recipe-form and product-page defects from the design review are gone.

**Architecture:** One shared `PageHeading` component (shopping pages and the Accounts list). `ShoppingTabs` loses its props and reads its counts through a new `useShoppingTabCounts()` hook, whose rules are plain functions in `src/lib/shopping/tabs.ts`. Prices gets the list's aisle heading (one shared `AisleHeading` component) and the list's "Other items" name. The remaining items are local edits to existing components, each rule that can be a function going into `src/lib/` with tests.

**Tech Stack:** Next.js 15 App Router, React Query 5, next-auth 4 (`useSession`), Tailwind v4 tokens, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-ui-redesign-finish-design.md`, section "PR C: shopping consistency", plus "Checks for every PR", Constraints and Anti-goals. Read the project `CLAUDE.md` in full before Task 1: its "Shopping" code map and conventions bind every task.

## Global Constraints

- Tokens only, never Tailwind palette colours; primary-coloured text is `text-link`; data colours are inline styles with `readableTextOn()` (spec, Constraints).
- Every rule a screen applies is a plain function in `src/lib/` with tests (Vitest cannot render components).
- No schema change, no migration, no new API route or query in this PR.
- Colour never carries meaning alone: an aisle dot always sits beside the aisle's name.
- Text on a data colour passes WCAG AA (`readableTextOn()`); the dots carry no text.
- Touch targets stay at least 44px (`min-h-11`/`h-11`) on phones, the tab pills included.
- The tab row is the same on all four tab pages, counts included, and takes no props but `current`.
- Sub-pages (a recipe and its add/edit pages, new recipe, a kind, a product, a receipt) keep a back link and get no tab row.
- Branch: `git switch -c feat/ui-shopping-consistency --no-track origin/master` in its own worktree under `.claude/worktrees/`; link `node_modules` (`ln -s ../../../node_modules node_modules`) and `.env` from the main checkout, then `yarn prisma generate`. PR C does not depend on PR A or B; if B has merged first, rebase and keep B's Accounts list heading markup replaced by `PageHeading`.
- Commits: Conventional Commits, no AI attribution of any kind, stage paths by name (never `git add -A`: worktrees are not git-ignored).
- Verify commands, each its own run, launched together: `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test` (one file: `yarn test <path>`); then `yarn build` alone (never beside `yarn type-check`: TS6053). A test claim carries counts (files, tests, failures, exit code).

## Review Focus

1. **A tab page opened cold** (Recipes or Prices as the first page after launch): the counts arrive after the page; until then List and Receipts show no count and nothing else moves or errors. → Task 2, `shoppingTabCounts` "answers null while the list or trips are not loaded" and `shoppingTabItems` "shows no count for an unknown or zero count".
2. **Rows added without signal**: the list count on Prices equals the list page's count, queued adds included (the list page counts `applyQueueToList` output). → Task 2, "counts a queued add of a new kind as one more line" and "joins a queued add to its kind's line".
3. **The list's 15 s poll leaking onto other tabs**: Recipes and Prices must not start polling `/api/shopping/items`. → Task 2 Step 3 (hook built on `useQuery` without `refetchInterval`) and Task 6's request count.
4. **Long names** (a recipe "Grandma's slow-cooked beef and bean chili (seed)", a long kind, a long ingredient): the condensed heading and the add-to-list name wrap, never truncate or push the row wider than 390px. → Task 1 (`break-words` on `PageHeading`), Task 4 (no `truncate`), checked on the Task 6 screenshots.
5. **A kind whose category id is not among the household's categories, or none**: the kind page shows the "Other items" dot, never a blank. → Task 3, `kindAisle` "falls back to Other items for no category or an unknown id".

---

## Load check (the tab row's counts)

What `useShoppingTabCounts()` adds per page, given the hooks as they are (`src/hooks/useShoppingList.ts`, `src/hooks/useShoppingTrips.ts`, default `staleTime` 60 s and `refetchOnWindowFocus: 'always'` from `src/lib/query-client.ts`):

| Page            | List (`GET /api/shopping/items`, `getShoppingList()`)                                  | Trips (`GET /api/shopping/trips`, `getPendingTrips()`)        |
| --------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| List            | nothing new: same key, seeded and polled by the page's `useShoppingList(initialItems)` | nothing new: seeded by `usePendingTrips(initialPendingTrips)` |
| Receipts        | one request on mount (if older than 60 s) and on refocus                               | nothing new: seeded by `ReceiptsPageClient`                   |
| Recipes, Prices | one request on mount (if older than 60 s) and on refocus                               | one request on mount (if older than 60 s) and on refocus      |

Both are single household-scoped reads already made by the list page; no poll is added. The trap: calling `useShoppingList()` from the tab row would add the 15 s poll (`shoppingListRefetchInterval`) to every tab page. The hook must use its own `useQuery` with the same key and `queryFn` and no `refetchInterval`.

## File map

- Create `src/components/ui/page-heading.tsx` — the condensed h1.
- Create `src/lib/shopping/tabs.ts` — tab descriptors and the count rules. Test `src/tests/lib/shopping/tabs.test.ts`.
- Create `src/hooks/useShoppingTabCounts.ts` — wires session, queue and the two queries to `shoppingTabCounts()`.
- Create `src/components/shopping/aisle-heading.tsx` — dot + name (+ count) section heading, shared by the list and Prices.
- Create `src/components/ui/textarea.tsx` — Input's look for multi-line fields.
- Modify `src/components/shopping/shopping-tabs.tsx`, `shopping-page-client.tsx`, `receipts-page-client.tsx`, `receipt-page-client.tsx`, `product-tags-editor.tsx`; `src/components/recipes/add-to-list-client.tsx`, `recipe-form.tsx`, `ingredient-row.tsx`; every `src/app/shopping/**/page.tsx` with an h1; `src/app/accounts/page.tsx`.
- Modify `src/lib/shopping/list-view.ts` (export the "Other items" label, add `kindAisle`), `src/lib/queries/shopping-prices.ts` (use that label), `src/lib/recipes/add-to-list-form.ts` (`showsUnit`).
- Modify `CLAUDE.md` (code map, Task 6).

---

### Task 1: One page heading

**Files:**

- Create: `src/components/ui/page-heading.tsx`
- Modify: `src/components/shopping/shopping-page-client.tsx:183-190`, `src/app/shopping/trips/page.tsx:14`, `src/app/shopping/recipes/page.tsx:24`, `src/app/shopping/recipes/new/page.tsx:20`, `src/app/shopping/recipes/[id]/page.tsx:30`, `src/app/shopping/recipes/[id]/edit/page.tsx:31`, `src/app/shopping/recipes/[id]/add/page.tsx:27`, `src/app/shopping/prices/page.tsx:25`, `src/app/shopping/kinds/[id]/page.tsx:54`, `src/app/shopping/products/[id]/page.tsx:35`, `src/components/shopping/receipt-page-client.tsx:128`, `src/app/accounts/page.tsx:42`

**Interfaces:**

- Produces: `export default function PageHeading({ children, className }: { children: React.ReactNode; className?: string }): JSX.Element` — renders `<h1>` with `text-foreground text-3xl font-extrabold [font-stretch:75%] break-words` merged through `cn()` with `className` (callers pass margins and, on the list, `sr-only` in shop mode).

No rule to test (pure markup); the check is the type-check, a grep and Task 6's screenshots.

- [ ] **Step 1: Create `PageHeading`** (server-safe: no `'use client'`, no hooks).
- [ ] **Step 2: Replace each h1 listed above with `PageHeading`**, keeping each page's spacing (`mt-2`, `mb-3`/`mb-4`) through `className`; the list keeps `cn(shopping && 'sr-only')`. The receipt page and the product page keep their subtitle line below it.
- [ ] **Step 3: Verify nothing old is left**

Run: `rg -n "<h1" src/app/shopping src/components/shopping src/components/recipes src/app/accounts/page.tsx`
Expected: no match (every title there is `PageHeading`). Then `yarn type-check` and `yarn lint`: exit 0.

- [ ] **Step 4: Commit**

```bash
git add src/components/ui/page-heading.tsx src/components/shopping/shopping-page-client.tsx src/components/shopping/receipt-page-client.tsx src/app/shopping src/app/accounts/page.tsx
git commit -m "feat(ui): share one condensed page heading"
```

(Quote any path with `[id]` in it: the shell is zsh, where an unquoted `[id]` is a glob. `src/app/shopping` staged as a directory is fine here: it holds only tracked page files; check `git status` shows nothing else under it.)

---

### Task 2: The tab row on all four pages, counts from the hooks

**Files:**

- Create: `src/lib/shopping/tabs.ts`, `src/hooks/useShoppingTabCounts.ts`
- Modify: `src/components/shopping/shopping-tabs.tsx`, `src/components/shopping/shopping-page-client.tsx:191-195`, `src/components/shopping/receipts-page-client.tsx:20-23`, `src/app/shopping/recipes/page.tsx`, `src/app/shopping/prices/page.tsx`
- Test: `src/tests/lib/shopping/tabs.test.ts`

**Interfaces:**

- Consumes: `PageHeading` (Task 1); `groupShoppingList()` (`list-view.ts`), `applyQueueToList()` and `EMPTY_QUEUE`, `QueueState` (`offline-queue.ts`), `queueStore` (`queue-store.ts`), `shoppingKeys`, `fetchShoppingList`, `fetchPendingTrips` (`client.ts`).
- Produces, in `src/lib/shopping/tabs.ts`:
  - `export type ShoppingTabKey = 'list' | 'recipes' | 'prices' | 'receipts'`
  - `export interface ShoppingTabCounts { list: number | null; receipts: number | null }`
  - `export interface ShoppingTab { key: ShoppingTabKey; href: string; label: string; count: number | null }`
  - `export function shoppingTabItems(counts: ShoppingTabCounts): ShoppingTab[]` — the four tabs in order, hrefs `/shopping`, `/shopping/recipes`, `/shopping/prices`, `/shopping/trips`, labels `List`, `Recipes`, `Prices`, `Receipts`; `count` only on List and Receipts, `null` when the count is null or 0.
  - `export function shoppingTabCounts(input: { items: ShoppingListItemJson[] | undefined; trips: PendingTripJson[] | undefined; queue: QueueState; user: { id: string; name: string | null } | null }): ShoppingTabCounts` — `list` is the number of lines `groupShoppingList()` makes of the list with the queue applied (`applyQueueToList`, only when `user` is known), the same number the list page shows; `receipts` is `trips.length`; each `null` while its data is `undefined`.
- Produces, in `src/hooks/useShoppingTabCounts.ts`: `export function useShoppingTabCounts(): ShoppingTabCounts`.
- Produces: `ShoppingTabs({ current }: { current: ShoppingTabKey })` — `'use client'`, no count props.

- [ ] **Step 1: Write the failing tests** in `src/tests/lib/shopping/tabs.test.ts` (build list items and queued adds with the fixture style of `list-view.test.ts` and `offline-queue.test.ts`):

```ts
describe('shoppingTabItems', () => {
  it('lists the four tabs in order with their pages', () => {
    const tabs = shoppingTabItems({ list: 3, receipts: 2 });
    expect(tabs.map((t) => [t.key, t.href, t.label])).toEqual([
      ['list', '/shopping', 'List'],
      ['recipes', '/shopping/recipes', 'Recipes'],
      ['prices', '/shopping/prices', 'Prices'],
      ['receipts', '/shopping/trips', 'Receipts'],
    ]);
    expect(tabs.map((t) => t.count)).toEqual([3, null, null, 2]);
  });
  it('shows no count for an unknown or zero count', () => {
    expect(
      shoppingTabItems({ list: null, receipts: 0 }).map((t) => t.count)
    ).toEqual([null, null, null, null]);
  });
});

describe('shoppingTabCounts', () => {
  it('counts lines, not rows: two unticked rows of one kind are one line', () => {
    // two open "Milk" rows + one "Bread" row -> list 2
  });
  it("counts each person's ticked rows of a kind as their own line", () => {
    // "Milk" open + "Milk" ticked by u1 -> list 2 (as groupShoppingList does)
  });
  it('counts a queued add of a new kind as one more line', () => {
    // one server row + enqueue(EMPTY_QUEUE, add of a new kind), user {id:'u1'} -> list 2
  });
  it("joins a queued add to its kind's line", () => {
    // server "Milk" open + queued add of "milk" -> list 1
  });
  it('ignores the queue while the user is not known', () => {
    // same queue, user null -> list 1
  });
  it('counts every pending trip', () => {
    // trips of length 3 -> receipts 3
  });
  it('answers null while the list or trips are not loaded', () => {
    expect(
      shoppingTabCounts({
        items: undefined,
        trips: undefined,
        queue: EMPTY_QUEUE,
        user: null,
      })
    ).toEqual({ list: null, receipts: null });
  });
});
```

- [ ] **Step 2: Run to verify they fail**

Run: `yarn test src/tests/lib/shopping/tabs.test.ts`
Expected: FAIL, cannot resolve `@/lib/shopping/tabs`.

- [ ] **Step 3: Implement `tabs.ts`, then `useShoppingTabCounts()`**

The hook: `useSession()` for `{ id, name }` (null until the session loads); the queue through `useSyncExternalStore(queueStore.subscribe, () => (userId ? queueStore.snapshot(userId) : EMPTY_QUEUE), () => EMPTY_QUEUE)`; `useQuery({ queryKey: shoppingKeys.list(), queryFn: fetchShoppingList })` and `useQuery({ queryKey: shoppingKeys.pendingTrips(), queryFn: fetchPendingTrips })`, **no `refetchInterval`, no `initialData`** (see "Load check"; do not call `useShoppingList()` here). A failed fetch leaves `data` undefined, so the count is simply absent; no toast.

- [ ] **Step 4: Run to verify they pass**

Run: `yarn test src/tests/lib/shopping/tabs.test.ts`
Expected: PASS, 9 tests.

- [ ] **Step 5: Rebuild `ShoppingTabs`** on `shoppingTabItems(useShoppingTabCounts())`. The row must fit 390px with "List 27" and "Receipts 10" (spec item 2); the pick here is **tighter pills**: `px-3`, `gap-1.5`, the count as a separate `tabular-nums` span after the label (no "·" or brackets), `min-h-11` kept. Keep `overflow-x-auto` as the fallback; Task 6 measures that it does not scroll. Active pill stays `bg-foreground text-background`, tokens only.
- [ ] **Step 6: Wire the pages.** `ShoppingPageClient` and `ReceiptsPageClient` pass only `current` (they still seed the shared cache through their own `useShoppingList(initialItems)` / `usePendingTrips(initialTrips)` calls, which run before the tab row renders). Recipes and Prices: `PageHeading`, then `<ShoppingTabs current="recipes" />` / `"prices"` under it, and their "← Shopping list" back links are removed (a tab page has no back link, as on List and Receipts). Recipes keeps its "New recipe" button beside the heading.
- [ ] **Step 7: Verify.** `yarn type-check`, `yarn lint`, `yarn test`: exit 0, counts reported. `rg -n "listCount|receiptCount" src` → no match.
- [ ] **Step 8: Commit**

```bash
git add src/lib/shopping/tabs.ts src/hooks/useShoppingTabCounts.ts src/tests/lib/shopping/tabs.test.ts src/components/shopping/shopping-tabs.tsx src/components/shopping/shopping-page-client.tsx src/components/shopping/receipts-page-client.tsx src/app/shopping/recipes/page.tsx src/app/shopping/prices/page.tsx
git commit -m "feat(shopping): put the tab row on recipes and prices"
```

---

### Task 3: Aisle colours and "Other items" on Prices and the kind page

**Files:**

- Create: `src/components/shopping/aisle-heading.tsx`
- Modify: `src/lib/shopping/list-view.ts:38`, `src/lib/queries/shopping-prices.ts:91,134`, `src/app/shopping/prices/page.tsx`, `src/app/shopping/kinds/[id]/page.tsx`, `src/components/shopping/shopping-page-client.tsx` (its local `section()` heading)
- Test: `src/tests/lib/shopping/list-view.test.ts`, `src/tests/lib/queries/shopping-prices.test.ts:124`

**Interfaces:**

- Consumes: `aisleColor()` (`src/lib/colors.ts`).
- Produces:

  - `export const OTHER_ITEMS_LABEL = 'Other items'` in `list-view.ts` (the existing `NO_CATEGORY_LABEL`, renamed and exported; `groupShoppingList` keeps using it). `getPriceIndex()` uses it instead of its own `NO_CATEGORY_NAME = 'No category'`, which is deleted.
  - `export function kindAisle(categoryId: string | null, categories: { id: string; name: string }[]): { label: string; color: string }` in `list-view.ts` — the category's name and `aisleColor(name)`, else `OTHER_ITEMS_LABEL` and `aisleColor(OTHER_ITEMS_LABEL)`.
  - `AisleHeading({ id, label, color, count }: { id: string; label: string; color: string; count?: number })` — the list's `h2` markup today (2.5 rounded dot with `style={{ background: color }}`, bold label, muted count when given).

- [ ] **Step 1: Write the failing tests**

```ts
// list-view.test.ts
describe('kindAisle', () => {
  it("answers the category's name and its aisle colour", () => {
    expect(kindAisle('c1', [{ id: 'c1', name: 'Dairy' }])).toEqual({
      label: 'Dairy',
      color: aisleColor('Dairy'),
    });
  });
  it('falls back to Other items for no category or an unknown id', () => {
    const other = { label: 'Other items', color: aisleColor('Other items') };
    expect(kindAisle(null, [])).toEqual(other);
    expect(kindAisle('gone', [{ id: 'c1', name: 'Dairy' }])).toEqual(other);
  });
});
```

In `shopping-prices.test.ts`, change the expected section name for kinds without a category from `'No category'` to `'Other items'` (line 124).

- [ ] **Step 2: Run to verify they fail**

Run: `yarn test src/tests/lib/shopping/list-view.test.ts` then `yarn test src/tests/lib/queries/shopping-prices.test.ts`
Expected: FAIL (`kindAisle` not exported; `'No category'` received).

- [ ] **Step 3: Implement** `OTHER_ITEMS_LABEL`, `kindAisle`, the `getPriceIndex()` label change and `AisleHeading`.
- [ ] **Step 4: Run to verify they pass** — same two commands, PASS.
- [ ] **Step 5: Use them.** The list page's `section()` renders `AisleHeading` (same output as today; its "Your basket" section passes `var(--primary)` as now). Prices: each category section's heading is `AisleHeading` with `aisleColor(category.name)` and the kind count; cards `rounded-2xl` like the list. Kind page: under the heading, a line with the `kindAisle(comparison.kind.categoryId, categories)` dot and label (the dot beside the name, never alone).
- [ ] **Step 6: Verify** — `yarn type-check`, `yarn lint`, `yarn test`: exit 0 with counts.
- [ ] **Step 7: Commit**

```bash
git add src/components/shopping/aisle-heading.tsx src/lib/shopping/list-view.ts src/lib/queries/shopping-prices.ts src/app/shopping/prices/page.tsx 'src/app/shopping/kinds/[id]/page.tsx' src/components/shopping/shopping-page-client.tsx src/tests/lib/shopping/list-view.test.ts src/tests/lib/queries/shopping-prices.test.ts
git commit -m "feat(shopping): show aisle colours on prices"
```

(`src/lib/queries/` is a risk path; this change only renames a label, no query shape changes. Say so in the PR body.)

---

### Task 4: Add to list layout

**Files:**

- Modify: `src/lib/recipes/add-to-list-form.ts`, `src/components/recipes/add-to-list-client.tsx:104-170`
- Test: `src/tests/lib/recipes/add-to-list-form.test.ts`

**Interfaces:**

- Produces: `export function showsUnit(row: Pick<AddRowDraft, 'quantityText'>): boolean` — true when `quantityText.trim() !== ''` (an unreadable amount still shows its unit, so the person sees what they are fixing).

- [ ] **Step 1: Write the failing test**

```ts
describe('showsUnit', () => {
  it('hides the unit while the amount is blank', () => {
    expect(showsUnit({ quantityText: '' })).toBe(false);
    expect(showsUnit({ quantityText: '   ' })).toBe(false);
  });
  it('shows it once an amount is typed, readable or not', () => {
    expect(showsUnit({ quantityText: '2' })).toBe(true);
    expect(showsUnit({ quantityText: 'abc' })).toBe(true);
  });
});
```

- [ ] **Step 2: Run to verify it fails** — `yarn test src/tests/lib/recipes/add-to-list-form.test.ts`: FAIL, `showsUnit` not exported.
- [ ] **Step 3: Implement `showsUnit`.**
- [ ] **Step 4: Run to verify it passes** — same command, PASS.
- [ ] **Step 5: Lay out the row.** Each `li` is a column: first the checkbox and the ingredient name on their own line (name wraps with `break-words`, no `truncate`), then the amount input and, only when `showsUnit(row)`, the unit select. Checkbox: `accent-primary h-5 w-5` (Tailwind v4's `accent-color` from the cobalt `--primary` token; **not** `accent-accent`, which is the grey shadcn `--accent`). `addToListBody` is unchanged: it already sends a unit only with an amount.
- [ ] **Step 6: Verify** — `yarn type-check`, `yarn lint`: exit 0.
- [ ] **Step 7: Commit**

```bash
git add src/lib/recipes/add-to-list-form.ts src/components/recipes/add-to-list-client.tsx src/tests/lib/recipes/add-to-list-form.test.ts
git commit -m "fix(recipes): give add-to-list names their own line"
```

---

### Task 5: Receipt back link, recipe form fields, product tags label

**Files:**

- Create: `src/components/ui/textarea.tsx`
- Modify: `src/components/shopping/receipt-page-client.tsx`, `src/components/recipes/recipe-form.tsx:170-182`, `src/components/recipes/ingredient-row.tsx:72`, `src/components/shopping/product-tags-editor.tsx`

**Interfaces:**

- Produces: `Textarea(props: React.ComponentProps<'textarea'>)` — the same base classes as `Input` (`border-input`, `bg-transparent dark:bg-input/30`, `shadow-xs`, the `focus-visible` ring and `aria-invalid` lines), without `h-9`, with `min-h-24 py-2`.

Markup only; checked on Task 6's screenshots and one Playwright click.

- [ ] **Step 1: Receipt back link.** It reads "← Receipts" and goes to `/shopping/trips`, still through `finishReceipt` (typed prices are saved before leaving; that behaviour stays). Give `finishReceipt` and `leave` a destination, `type ReceiptExit = '/shopping' | '/shopping/trips'`; the back link passes `'/shopping/trips'`, Done keeps `'/shopping'`, and the difference confirm carries the destination it was opened with (`confirm` becomes `{ kind: 'done'; to: ReceiptExit } | { kind: 'undo' } | null`). Undo still leaves to `/shopping` (its items are back on the list).
- [ ] **Step 2: Recipe form.** The method field becomes `Textarea` with `id="recipe-method"`; every field is `Input`, `Textarea` or `SelectTrigger`, all `h-11` where single-line. The ingredient input placeholder becomes `"Ingredient"`.
- [ ] **Step 3: Product tags.** A visible `<label htmlFor="product-tags">Tags</label>` above the input (`text-foreground text-sm font-medium`), the input gets `id="product-tags"` and loses its `aria-label`, placeholder `"e.g. marinated, premium"`; a muted hint "Separated by commas" linked by `aria-describedby`.
- [ ] **Step 4: Verify** — `yarn type-check`, `yarn lint`, `yarn format:check`: exit 0.
- [ ] **Step 5: Commit**

```bash
git add src/components/ui/textarea.tsx src/components/shopping/receipt-page-client.tsx src/components/recipes/recipe-form.tsx src/components/recipes/ingredient-row.tsx src/components/shopping/product-tags-editor.tsx
git commit -m "fix(shopping): tidy receipt, recipe and tag fields"
```

---

### Task 6: Checks, screenshots and the code map

**Files:**

- Modify: `CLAUDE.md` (Shopping code map)
- Scratch (not committed): copies of `/tmp/claude-1000/s/779248918258/scratchpad/start.sh`, `mint.cjs`, `shot.cjs`, `ids.cjs` in the executing session's own scratchpad.

- [ ] **Step 1: The four checks, each its own run, launched together:** `yarn lint`, `yarn format:check`, `yarn type-check`, `yarn test`. Expected: each exit 0; record the test summary (files, tests, failures). Then `yarn build` alone: exit 0.
- [ ] **Step 2: Start `next start`.** Copy the scripts and change the worktree path in `start.sh` (`cd …/review-redesign`) to this branch's worktree; it serves on port 3005 with longer database timeouts. Run it with a short await so it moves to the background. Mint the cookie: `node --env-file=.env <scratch>/mint.cjs <worktree>` (from the worktree, so `.env` is `nonprod`'s; a plain `node` run does not read `.env`). Get ids: `node --env-file=.env <scratch>/ids.cjs <worktree>` (`r` recipe, `k` kind, `p` product, `tr` trip). If `nonprod` has no seed rows, `yarn seed:nonprod` first.
- [ ] **Step 3: Extend `shot.cjs`** to record `console` messages of type `error` beside `pageerror` (spec goal 5), and to report, on the four tab pages, `nav[aria-label="Shopping"]` `scrollWidth` vs `clientWidth` after setting the List and Receipts count spans to `27` and `10` through `page.evaluate` (the review's worst case, no writes).
- [ ] **Step 4: Shoot** at 390×844, `light` then `dark`: `/shopping`, `/shopping/recipes`, `/shopping/prices`, `/shopping/trips`, `/shopping/recipes/<r>`, `/shopping/recipes/<r>/add`, `/shopping/recipes/<r>/edit`, `/shopping/recipes/new`, `/shopping/kinds/<k>`, `/shopping/products/<p>`, `/shopping/trips/<tr>`, `/accounts`. Expected: no page or console errors; `scrollWidth <= clientWidth` on all four tab pages; the same heading everywhere; tabs on the four tab pages and back links on the rest; dots on every Prices section and on the kind page; add-to-list names on their own line, cobalt checkboxes, no unit on a blank amount; "Tags" label visible; one input style on the recipe form. Read every picture.
- [ ] **Step 5: Two behaviour checks in the same browser:** on the receipt page, clicking "← Receipts" ends on `/shopping/trips`; on `/shopping/prices`, over 40 s, at most one `GET /api/shopping/items` request (no 15 s poll; listen with `page.on('request')`).
- [ ] **Step 6: Stop the server** (`pkill -f next-server`).
- [ ] **Step 7: Update `CLAUDE.md`'s Shopping map:** the tab row reads its counts itself (`useShoppingTabCounts()`, rules in `src/lib/shopping/tabs.ts`; no poll on Recipes/Prices, and why), `PageHeading` (`src/components/ui/page-heading.tsx`) for every shopping title and the Accounts list, `AisleHeading` shared by the list and Prices, and Prices naming the no-category section "Other items". Only lines the work changed.
- [ ] **Step 8: Commit**

```bash
git add CLAUDE.md
git commit -m "docs: map the shopping tab row and page heading"
```

---

### Task 7: Whole-branch review

- [ ] **Step 1: Dispatch a `task-reviewer-capable` agent** on `origin/master..HEAD` of this branch, with the spec section "PR C", Constraints, Anti-goals and this plan. Ask it to check in particular: no Tailwind palette colours; the tab row adds no poll and counts the same lines as the list page; every shopping title is `PageHeading`; the receipt's typed prices are still saved before leaving by either exit; dark mode on every touched component.
- [ ] **Step 2: Fix the findings** (each a commit), re-run the four checks and the build, and re-shoot any page a fix touched.
- [ ] **Step 3: Hand over** for Vlad's look on his phone before the PR is opened or merged (spec, "Checks for every PR"); no push or PR without his go-ahead.

---

## Self-review

- **Spec coverage:** C1 tabs → Task 2; C2 fit → Task 2 Step 5 + Task 6 Step 3; C3 heading (shopping + Accounts) → Task 1; C4 Prices dots, "Other items", kind colour → Task 3; C5 add to list → Task 4; C6 receipt back link → Task 5 Step 1; C7 recipe form → Task 5 Step 2; C8 Tags label → Task 5 Step 3; checks, screenshots, review → Tasks 6–7. Anti-goals: no colour alone (dots beside names), no new money figures, no currency sums touched.
- **Types:** `ShoppingTabKey`, `ShoppingTabCounts`, `shoppingTabItems`, `shoppingTabCounts`, `useShoppingTabCounts`, `OTHER_ITEMS_LABEL`, `kindAisle`, `AisleHeading`, `showsUnit`, `PageHeading`, `Textarea`, `ReceiptExit` are each defined once and used with the same names.
- **Not testable in Vitest:** the pill sizes, the heading, the textarea, the back link and the poll; each has a named check in Task 6.
