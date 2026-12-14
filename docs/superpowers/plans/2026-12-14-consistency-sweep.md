# Consistency sweep: implementation plan

Spec: `docs/superpowers/specs/2026-12-14-consistency-sweep-design.md`
(status: self-approved overnight, pending reviewer). Branch
`claude/consistency-sweep`, cut from `origin/master`.

Run the tasks in order. Tasks 1 and 6 both touch
`src/app/transactions/[id]/page.tsx`, `src/app/transfers/[id]/edit/page.tsx`
and `src/app/accounts/[id]/not-found.tsx` (class names in 1, the
`BackLink` props in 6); no other file is shared between tasks.

Every task ends with these, each its own run, sent together:

- `yarn test <the task's test files>` (where it has tests), then the full
  `yarn test` once at the end of the task
- `yarn run lint`
- `yarn run type-check`
- `yarn run format:check` (format only the touched files:
  `yarn prettier --write <files>`)

No task needs a database or a browser. Vitest cannot render JSX here, so
every rule is a plain function with its test in `src/tests/**`.

---

## Task 1: `font-display` and Spending's title

**Implementer:** `implementer-transcribe` (mechanical; every edit given).
**Risk:** none (class names only; no path under `src/app/api/**`,
`src/lib/queries/**`, `prisma/**`).

**Files**

- `src/app/globals.css`: after the `@layer base { … }` block, add

  ```css
  /* The redesign's condensed display face: titles and hero figures. */
  @utility font-display {
    font-stretch: 75%;
    font-weight: 800;
  }
  ```

- In each line below, remove both `font-extrabold` and `[font-stretch:75%]`
  and add `font-display` (Prettier's Tailwind plugin sorts the class
  order):
  - `src/components/ui/page-heading.tsx:18`
  - `src/components/shopping/shopping-hero.tsx:78`
  - `src/components/transactions/amount-hero.tsx:9`, `:23`
  - `src/components/spending/week-strip.tsx:142`
  - `src/components/home/currency-tiles.tsx:42`
  - `src/components/home/home-hero.tsx:64`
  - `src/components/home/shopping-card.tsx:25`
  - `src/components/reports/report-hero.tsx:70`
  - `src/components/accounts/account-summary.tsx:30`, `:39`
  - `src/components/transfers/transfer-details.tsx:84`, `:88`
  - `src/app/transactions/[id]/page.tsx:102`, `:144`, `:150`
  - `src/app/accounts/[id]/not-found.tsx:12`
  - `src/app/transfers/[id]/edit/page.tsx:43`
- `src/components/ui/page-heading.tsx`: doc comment gains "and Spending"
  ("every shopping page, the Accounts list and Spending").
- `src/components/spending/spending-page-client.tsx:202`:
  `<h1 className="text-3xl font-bold">Spending</h1>` →
  `<PageHeading>Spending</PageHeading>`, with
  `import PageHeading from '@/components/ui/page-heading';`.

**Interface:** none.

**Tests:** none (classes). Check by search, which must print nothing:

- Grep for `font-stretch:75%` under `src/` → no match.

**Acceptance:** `yarn test`, `yarn run lint`, `yarn run type-check`,
`yarn run format:check`.

---

## Task 2: Borderless report and shopping cards, Finish trip chevron, grey add button

**Implementer:** `implementer-transcribe`.
**Risk:** none.

**Files**

- `src/components/reports/trend-chart.tsx:20`:
  `rounded-2xl border bg-card px-3 pt-3 pb-2` →
  `rounded-2xl bg-card px-3 pt-3 pb-2`.
- `src/components/reports/category-list.tsx:42`,
  `src/app/reports/page.tsx:149`, `src/app/shopping/prices/page.tsx:62`,
  `src/components/shopping/shopping-page-client.tsx:144`:
  `divide-y rounded-2xl border bg-card` → `divide-y rounded-2xl bg-card`.
  Leave `reports/page.tsx:99` (the chips) and the banners at
  `shopping-page-client.tsx:192`, `:210`, `:228` as they are.
- `src/components/shopping/add-list-item-form.tsx:167`:
  `space-y-3 rounded-2xl border bg-card p-3` → `space-y-3 rounded-2xl bg-card p-3`.
- `add-list-item-form.tsx:189-193`, the submit `Button`:
  `className={cn(controlClass, 'shrink-0')}` →
  `className={cn(controlClass, 'shrink-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100')}`.
- `shopping-page-client.tsx:413-416`, the Finish trip bar's right side:

  ```tsx
  <span className="flex items-center gap-1">
    {progress.mine} {progress.mine === 1 ? 'item' : 'items'}
    <ChevronRight
      aria-hidden
      className="size-5"
    />
  </span>
  ```

  with `ChevronRight` added to that file's `lucide-react` import (`:44`).

- `src/components/loading/page-skeletons.tsx`: no change (its report cards
  have no border already; see the spec, part 2).

**Interface:** none.

**Tests:** none in Vitest (classes and an icon).

**Acceptance:** `yarn test`, `yarn run lint`, `yarn run type-check`,
`yarn run format:check`.

---

## Task 3: Receipts wording, `formatShort`, sentence-case section headings

**Implementer:** `implementer` (sonnet).
**Risk:** none. Two edits are inside risk paths
(`src/app/api/shopping/trips/route.ts:14`,
`src/lib/queries/shopping-trips.ts:239`) but are doc comments only; no code
there changes.

**Files**

- `src/lib/date.ts`: `formatShort()` as below.
- `src/lib/shopping/receipt-form.ts`: add `pendingTripsToggle()`; comment
  at `:88` says "Prices to add".
- `src/components/shopping/pending-trips.tsx`:
  - doc comment `:14` → `"Prices to add": trips with at least one unpriced line.`
  - heading `:38-42`: class `mb-2 text-sm font-bold`, text "Prices to add".
  - `:43` `divide-y rounded-2xl border bg-card` → `divide-y rounded-2xl bg-card`.
  - `:60-63`, the amount:

    ```tsx
    {
      trip.amount !== null && trip.currency ? (
        <span className="text-sm font-semibold text-foreground">
          {formatMoney(trip.amount, trip.currency)}
        </span>
      ) : (
        <span className="text-sm text-muted-foreground">Payment deleted</span>
      );
    }
    ```

  - `:72-77`, the toggle: class
    `mt-1 flex min-h-11 items-center text-sm font-semibold text-link`, text
    `{pendingTripsToggle(showAll, trips.length)}`.
- `src/app/shopping/kinds/[id]/page.tsx:105`, `:144`, `:176` and
  `src/app/shopping/recipes/[id]/page.tsx:41`, `:70`:
  `mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase`
  → `mb-2 text-sm font-bold`.
- Comments only: `src/app/api/shopping/trips/route.ts:14` and
  `src/lib/queries/shopping-trips.ts:239`, "Receipts to enter" → "Prices to
  add".

**Interface**

```ts
// src/lib/date.ts
import { SHORT_MONTHS } from '@/lib/time-zone';

/** A day for lists: "4 Dec". In the process's zone, as before. */
export function formatShort(date: Date | string | number): string {
  const d = dayjs(date);
  return `${d.date()} ${SHORT_MONTHS[d.month()]}`;
}

// src/lib/shopping/receipt-form.ts
/** The waiting-receipts list's toggle: "Show all 10", then "Show fewer". */
export const pendingTripsToggle = (showAll: boolean, count: number): string =>
  showAll ? 'Show fewer' : `Show all ${count}`;
```

**Tests**

`src/tests/lib/date.test.ts` (import `formatShort` beside `formatDateTime`):

```ts
describe('formatShort', () => {
  // Midday UTC: the same calendar day in any zone the tests run in.
  it('prints the day without a leading zero and a three-letter month', () => {
    expect(formatShort('2026-12-04T12:00:00Z')).toBe('4 Dec');
    expect(formatShort('2026-09-14T12:00:00Z')).toBe('14 Sep');
  });
});
```

`src/tests/lib/shopping/receipt-form.test.ts` (add `pendingTripsToggle` to
the import):

```ts
describe('pendingTripsToggle', () => {
  it('offers every waiting receipt by count, then fewer', () => {
    expect(pendingTripsToggle(false, 10)).toBe('Show all 10');
    expect(pendingTripsToggle(true, 10)).toBe('Show fewer');
  });
});
```

**Acceptance:** `yarn test src/tests/lib/date.test.ts`,
`yarn test src/tests/lib/shopping/receipt-form.test.ts`, then `yarn test`;
`yarn run lint`, `yarn run type-check`, `yarn run format:check`. Grep
`tracking-wide` under `src/app/shopping` and in `pending-trips.tsx` → no
match.

---

## Task 4: Buttons in sentence case

**Implementer:** `implementer-transcribe`.
**Risk:** none.

**Files**

- `src/lib/transaction-entry.ts`: add `entrySubmitLabel()`.
- `src/components/transactions/create-transaction-form.tsx`:
  - `:546-548` → `{entrySubmitLabel(selectedType)}` (import it from
    `@/lib/transaction-entry`; the file already imports from there).
  - `:406` "Create Account" → "Create account".
  - `:527-529` comment: `so "Add" is reachable` → `so "Save" is reachable`.
- `src/components/transactions/edit-transaction-form.tsx:303` and
  `src/components/accounts/edit-account-form.tsx:225`: "Save Changes" →
  "Save changes".
- `src/components/transfers/edit-transfer-form.tsx:140`: `'Save'` →
  `'Save changes'`.
- `src/components/accounts/add-account-form.tsx:218`: "Create Account" →
  "Create account".
- `src/components/ui/intercepted-modal.tsx:60`: `label="Go Back"` →
  `label="Go back"`.
- `e2e/date-picker.spec.ts:69`: `{ name: 'Save Changes' }` →
  `{ name: 'Save changes' }`.

**Interface**

```ts
/** The "+" form's submit button: what it saves. Transfers say "Move money". */
export const entrySubmitLabel = (type: TransactionType): string =>
  type === TransactionType.INCOME ? 'Save income' : 'Save expense';
```

**Tests:** `src/tests/lib/transaction-entry.test.ts` (add
`entrySubmitLabel` to the import):

```ts
describe('entrySubmitLabel', () => {
  it('says what the button saves, in sentence case', () => {
    expect(entrySubmitLabel(TransactionType.EXPENSE)).toBe('Save expense');
    expect(entrySubmitLabel(TransactionType.INCOME)).toBe('Save income');
  });
});
```

**Acceptance:** `yarn test src/tests/lib/transaction-entry.test.ts`, then
`yarn test`; `yarn run lint`, `yarn run type-check`,
`yarn run format:check`. Grep `Save Changes|Create Account|Go Back|Add Expense|Add Income`
under `src/` and `e2e/` → no match.

---

## Task 5: Shopping line text and the line delete question

**Implementer:** `implementer` (sonnet).
**Risk:** API contract, additive: `ShoppingListItemJson` gains
`addedById` in `src/lib/queries/shopping.ts` (a risk path). No DB change,
no stored shape (the offline queue stores changes, not items), no route
code change. Review the diff of `src/lib/queries/shopping.ts` on its own.

**Files**

- `src/lib/queries/shopping.ts`: `addedById: string;` on
  `ShoppingListItemJson` (beside `addedBy`, doc "Who added it, by id: the
  list names only the partner"); `addedById: row.addedById` in
  `toShoppingListItemJson()`.
- `src/lib/shopping/offline-queue.ts:462`: the preview row gets
  `addedById: user.id` after `addedBy: null`.
- `src/lib/shopping/list-view.ts`: add `lineMeta()`.
- `src/lib/shopping/line-actions.ts`: add `deleteLineQuestion()`.
- `src/components/shopping/shopping-list-line.tsx`:
  - replace `waiting` and `meta` (`:58-65`) with
    `const meta = lineMeta(line, userId);`;
  - the dialog (`:249-275`): `const question = deleteLineQuestion(line);`
    title `{question.title}`, description `{question.description}`,
    `AlertDialogCancel` text "Keep", `AlertDialogAction` text
    `{question.action}`.
- Test fixtures typed `ShoppingListItemJson` gain `addedById` (tsc names
  any missed): `src/tests/lib/shopping/list-view.test.ts:31`
  (`addedById: 'u-vlad'`), `shop-view.test.ts:32` (`'u-vlad'`),
  `line-actions.test.ts:274` (`'u-vlad'`), `tabs.test.ts:28` (`'u-vlad'`),
  `offline-queue.test.ts:163` and `:341` (`'partner'`) and `:404`
  (`'partner'`).

**Interface**

```ts
// src/lib/shopping/list-view.ts
/**
 * The small text under an unticked line: how many times its kind was
 * added, that its one row waits to send, or who added it when that is the
 * partner. Null on a ticked line (its chip names who ticked it) and on a
 * row of your own.
 */
export function lineMeta(
  line: ShoppingListLine,
  userId: string
): string | null {
  if (line.checked) return null;
  if (line.items.length > 1) return `added ${line.items.length} times`;
  const [only] = line.items;
  if (isLocal(only)) return 'waiting to send';
  return only.addedBy && only.addedById !== userId
    ? `added by ${only.addedBy}`
    : null;
}

// src/lib/shopping/line-actions.ts
/** The question before a line of two or more rows goes from the list. */
export function deleteLineQuestion(line: ShoppingListLine): {
  title: string;
  description: string;
  action: string;
} {
  return {
    title: `Remove ${line.kind.name} from the list (added ${line.items.length} times)?`,
    description: line.dishes
      ? `They are on the list for ${line.dishes}.`
      : 'Each was added separately.',
    action: 'Remove',
  };
}
```

**Tests**

`src/tests/lib/shopping/list-view.test.ts` (import `lineMeta`; the base
`item()` fixture gets `addedById: 'u-vlad'`):

```ts
describe('lineMeta', () => {
  it('names who added a row only when it is the partner', () => {
    const [mine] = linesOf([onion('a', { addedBy: 'Vlad', addedById: 'me' })]);
    const [theirs] = linesOf([
      onion('a', { addedBy: 'Anna', addedById: 'partner' }),
    ]);
    expect(lineMeta(mine, 'me')).toBeNull();
    expect(lineMeta(theirs, 'me')).toBe('added by Anna');
  });

  it('counts the times a kind was added', () => {
    const [line] = linesOf([onion('a'), onion('b')]);
    expect(lineMeta(line, 'me')).toBe('added 2 times');
  });

  it('says a queued add waits to send', () => {
    const [line] = linesOf([
      onion('local:c1', { clientId: 'c1', addedBy: null, addedById: 'me' }),
    ]);
    expect(lineMeta(line, 'me')).toBe('waiting to send');
  });

  it('shows nothing on a ticked line, whose chip names who ticked it', () => {
    const [line] = linesOf([
      onion('a', { checkedAt: 'x', checkedById: 'me', checkedBy: 'Vlad' }),
    ]);
    expect(lineMeta(line, 'me')).toBeNull();
  });
});
```

`src/tests/lib/shopping/line-actions.test.ts` (import
`deleteLineQuestion`; `row()` gets `addedById: 'u-vlad'`):

```ts
describe('deleteLineQuestion', () => {
  it('asks to remove the kind and says how many times it was added', () => {
    expect(deleteLineQuestion(line([row('a', null), row('b', null)]))).toEqual({
      title: 'Remove Onions from the list (added 2 times)?',
      description: 'Each was added separately.',
      action: 'Remove',
    });
  });

  it('names the dishes the rows were added for', () => {
    const withDishes = {
      ...line([row('a', null), row('b', null)]),
      dishes: 'Curry, Dal',
    };
    expect(deleteLineQuestion(withDishes).description).toBe(
      'They are on the list for Curry, Dal.'
    );
  });
});
```

`src/tests/lib/queries/shopping.test.ts`, in `describe('toShoppingListItemJson')`:

```ts
it('sends who added the row by id, so the list can tell you from the partner', () => {
  expect(toShoppingListItemJson(row({ addedById: 'user-2' })).addedById).toBe(
    'user-2'
  );
});
```

`src/tests/lib/shopping/offline-queue.test.ts`, the first
`applyQueueToList` test's `toMatchObject` (`:179-184`) gains
`addedById: 'me'`.

**Acceptance:** `yarn test src/tests/lib/shopping/list-view.test.ts`,
`yarn test src/tests/lib/shopping/line-actions.test.ts`,
`yarn test src/tests/lib/queries/shopping.test.ts`,
`yarn test src/tests/lib/shopping/offline-queue.test.ts`, then `yarn test`
(the API route tests use `toMatchObject` on list items, so they hold);
`yarn run lint`, `yarn run type-check`, `yarn run format:check`.

---

## Task 6: The back link names its fallback place

**Implementer:** `implementer` (sonnet).
**Risk:** none (client component; hydration handled as the spec, part 6,
says).

**Files**

- `src/lib/nav.ts`: add `backLinkPlace()` and `backLinkLabel()` after
  `browserCanGoBack()`.
- `src/components/back-link.tsx`: drop the `label` prop; derive it.
- Callers drop `label`: `src/app/transactions/[id]/page.tsx:78`, `:96`,
  `:128`; `src/app/transfers/[id]/edit/page.tsx:37`;
  `src/app/accounts/[id]/page.tsx:104`; `src/app/accounts/[id]/not-found.tsx:7`.

**Interface**

```ts
// src/lib/nav.ts
/** The place a back link's target is called in the top bar, else "Back". */
export function backLinkPlace(href: string): string {
  return DESKTOP_LINKS.find((link) => link.href === href)?.label ?? 'Back';
}

/**
 * A back link's text: "Back" when it will return to the previous page,
 * else the place it goes to ("Spending" for `/transactions`).
 */
export function backLinkLabel(href: string, canGoBack: boolean): string {
  return canGoBack ? 'Back' : backLinkPlace(href);
}
```

```tsx
// src/components/back-link.tsx (the parts that change)
import { backLinkLabel, browserCanGoBack } from '@/lib/nav';
import { useSyncExternalStore } from 'react';

/** History does not change while the page is open: nothing to listen to. */
const subscribe = () => () => {};

/**
 * A detail page's "← Accounts", "← Spending" or "← Back". With `back`, it
 * returns to the previous page when there is one ("Back") and otherwise
 * goes to `href`, named after the place. The server cannot see the history,
 * so the server render and hydration name the place and the browser
 * switches to "Back" after hydration; a client-side mount reads the browser
 * at once. Before hydration the link is a plain link to `href`, so its name
 * always matches where a tap goes.
 */
export default function BackLink({
  href,
  back = false,
}: {
  href: string;
  back?: boolean;
}) {
  const router = useRouter();
  const canGoBack = useSyncExternalStore(
    subscribe,
    () => back && browserCanGoBack(),
    () => false
  );
  const label = backLinkLabel(href, canGoBack);
  // … the <a> as today, rendering {label}; onClick unchanged
}
```

**Tests:** `src/tests/lib/nav.test.ts` (add `backLinkLabel`,
`backLinkPlace` to the import):

```ts
describe('backLinkLabel', () => {
  it('names the place it falls back to when there is no page to go back to', () => {
    expect(backLinkLabel('/transactions', false)).toBe('Spending');
    expect(backLinkLabel('/accounts', false)).toBe('Accounts');
  });

  it('says Back when it will return to the previous page', () => {
    expect(backLinkLabel('/transactions', true)).toBe('Back');
  });
});

describe('backLinkPlace', () => {
  it('reads the names from the top bar', () => {
    expect(backLinkPlace('/dashboard')).toBe('Home');
    expect(backLinkPlace('/reports')).toBe('Report');
  });

  it('says Back for a place the top bar does not name', () => {
    expect(backLinkPlace('/shopping/prices')).toBe('Back');
  });
});
```

**Acceptance:** `yarn test src/tests/lib/nav.test.ts`, then `yarn test`;
`yarn run lint`, `yarn run type-check`, `yarn run format:check`. Grep
`label="Back"` and `<BackLink` with `label=` under `src/` → no match.

---

## Task 7: Docs (main session)

Not for an implementer. After task 6, per the project's docs rule:

- `CLAUDE.md`, "The look": `font-display` is the condensed display face
  (`font-stretch: 75%`, weight 800), never a hand-written
  `[font-stretch:75%]`; `cn()` reads it as a font family.
- `CLAUDE.md`, the transaction page's back-link paragraph: `BackLink`
  takes no label; `backLinkLabel()` / `backLinkPlace()` in `nav.ts`; the
  server names the place, the browser switches to "Back" after hydration.
- `CLAUDE.md`, Shopping, "The merged line": `ShoppingListItemJson.addedById`;
  the line's small text is `lineMeta()`, the line delete question
  `deleteLineQuestion()`; the receipts heading is "Prices to add".
- `docs/browser-checks.md:193`, `:245`: "Receipts to enter" → "Prices to
  add"; add a check: on a reload of an entry page opened from Spending, the
  back link reads "Spending" for a moment, then "Back".

---

## E2E specs touched

E2E cannot run in this environment; the owner runs them after `yarn run
build` (`yarn run test:e2e`).

Edited:

- `e2e/date-picker.spec.ts:69`: `getByRole('button', { name: 'Save Changes' })`
  → `{ name: 'Save changes' }` (task 4).

Unedited, to re-run because their screens change:

- `e2e/shopping.spec.ts`: the Finish trip bar (`:161`, matched by
  `/^Finish trip/`, still matches without the arrow), the list without
  card borders (task 2), the line text (task 5).
- `e2e/loading-shapes.spec.ts`: the report outline (chips and hero above
  the now borderless cards, task 2) and the edit form outline (task 4
  changes only the button text).
- `e2e/pages.spec.ts`: `/transactions` renders with `PageHeading` (task 1).
- `e2e/dialog.spec.ts`: the "+" modal, whose submit now reads "Save
  expense" (task 4).
- `e2e/accounts.spec.ts`: account rows and summary with `font-display`
  (task 1).
- `e2e/loading-feedback.spec.ts`: the report's `h1` (task 1 changes its
  hero figure's classes only).

No e2e spec asserts "Add Expense", "Create Account", "Go Back", "entries",
"Show all", "Receipts to enter" or the back link's "Back" (searched
`e2e/`).

## Amendments after the plan check and spec review (2026-12-14, overnight)

These override the tasks above where they differ.

- **Task 2:** the Finish trip bar's arrow span is `shopping-page-client.tsx:414-416`
  (line 413, the "Finish trip" text, stays).
- **Task 3:** import `pendingTripsToggle` into `pending-trips.tsx` (it has no
  `receipt-form` import today). ESLint's `no-duplicate-imports` is an error:
  add to an existing import from the same module, never a second line.
- **Task 5:**
  - `src/tests/lib/queries/shopping.test.ts` (the `toEqual` in "sends dates as
    ISO strings…", about line 179-192): add `addedById: 'user-1'` to the
    expected object. Without it `yarn test` fails.
  - `lineMeta` and `deleteLineQuestion` join the existing imports at
    `shopping-list-line.tsx:17` and `:18-21`.
  - The line delete dialog's action (`Remove`) gets the red fill the app's
    other delete confirms use (look at how an existing delete
    `AlertDialogAction` is styled, e.g. the receipt line's or an entry's, and
    reuse that class); cancel reads `Keep`.
- **Task 6:** reword the comment on `browserCanGoBack()` (`src/lib/nav.ts`,
  about line 61), which says to call it in an event handler: it is now also
  read as a client-only `useSyncExternalStore` snapshot (the server has no
  `window`).
- **Task 7 (docs, main session):**
  - `docs/browser-checks.md:245-246`: "Show all (N)" becomes "Show all N"
    along with the heading.
  - The browser check for the back link covers a tap from Home (one-frame
    "Spending" then "Back") and a reload.
  - CLAUDE.md: add Spending to "Every shopping page's title, and the Accounts
    list's, is `PageHeading`".
  - Parking lot: `formatShort` in client components formats in the server's
    zone on the server render (possible hydration mismatch near midnight).
