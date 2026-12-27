# Shopping

Spec: `docs/superpowers/specs/2026-12-04-shopping-list-and-prices-design.md`.
Paths are relative to the repository root.

- Tables (migration `20261204120000_shopping_list`): `ProductCategory` →
  `ProductKind` → `Product` (brand, name, tags), `Shop`,
  `ShoppingListItem`, `ShoppingTrip` (one per expense), `PurchaseLine` (the
  price history). Every one carries `householdId`; the migration seeds nine
  categories per household.
- Names are unique case-insensitively through expression indexes on
  `lower(name)` that exist only in the migration's SQL (Prisma cannot express
  them; a schema-to-database diff or `migrate dev` would drop them). Names go
  through `normalizeName()` (`src/lib/shopping/names.ts`) before a write.
  A name matched with Prisma's `mode: 'insensitive'` (`equals`,
  `startsWith`) goes through `escapeLikePattern()` first: Prisma sends it
  to `ILIKE` unescaped, so `%`, `_` and `\` would act as wildcards (both
  checked on `nonprod`, 2026-12-04, Prisma 6.9; re-checked 2026-12-05 on 6.19.3). Re-check after a Prisma
  major upgrade: if it escaped them itself, or compared with `lower()`,
  escaped names would stop matching.
- Never recover from a unique violation (`isUniqueViolation()`, P2002)
  inside `db.$transaction`: Postgres refuses every later statement in that
  transaction. `findOrCreateKind()` (`src/lib/shopping/kinds.ts`) and the
  item create run on `db` and re-read after a P2002 (seen on `nonprod`: the
  `lower(name)` index reports as P2002).
- A quantity (`DECIMAL(12,3)`) is not money: it leaves the server through
  `toShoppingListItemJson()` (`src/lib/queries/shopping.ts`, with the shared
  `shoppingListItemInclude`), never `toJsonMoney()`, which rounds to cents.
- Routes: `/api/shopping/items` (GET the open list, POST an item; a known
  `clientId` answers 200 with the stored item; a typed `brand`/`name`
  finds or creates the kind's product), `/api/shopping/items/[id]`
  (PATCH `{ checked }`: a tick never replaces the partner's, untick clears
  only your own, 409 once a trip took the item; DELETE, 409 too for the
  partner's tick: it is in their basket),
  `/api/shopping/categories`, `/api/shopping/kinds?q=`. Their 500 is
  `internalError()` from `src/lib/shopping/errors.ts`.
- The page: `/shopping` (`src/app/shopping/page.tsx`) →
  `src/components/shopping/` (the page client, the add form with kind
  suggestions, `shopping-list-line.tsx`, `shopping-list-tile.tsx`,
  `shopping-hero.tsx`, `shopping-tabs.tsx`). The redesign's rules are
  `src/lib/shopping/shop-view.ts`: shop mode is on while you have a tick
  (`isShopMode()`); it shows the cobalt "N of M" block
  (`shoppingProgress()`, counted in lines), what is left by aisle, your
  basket and the partner's collapsed (`shopSections()`). Rows or tiles is
  kept per device under `money-manager:shopping-view` (`useListView()`);
  a tile only ticks, deleting stays in rows. Tabs: List, Recipes, Prices,
  Receipts (`/shopping/trips`, the trips waiting for prices), the same
  row on all four pages (`ShoppingTabs`, which takes `current` and a
  required `seed`); sub-pages (a recipe, a kind, a product, a receipt)
  have a back link instead. The row reads its counts itself
  (`useShoppingTabCounts()`, rules in `src/lib/shopping/tabs.ts`: the
  list's merged lines with the offline queue applied, as the list page
  counts them) through a plain `useQuery` on the shared keys, never
  `useShoppingList()`, whose 15 s poll would then run on Recipes and
  Prices too. Each tab page's server render reads the list and the
  pending trips and passes them with the user as `seed` (initial data,
  and the user the queue is applied for until the session loads), so the
  counts are in the first paint. Every shopping page's
  title, and the Accounts list's and Spending's, is `PageHeading`
  (`src/components/ui/page-heading.tsx`); section headings with the aisle
  dot are `AisleHeading` (list and Prices). The block
  scrolls away and a fixed thin bar replaces it below the top bar, whose
  height it measures through the `data-top-bar` attribute in
  `navigation.tsx` (without it the thin bar hides under the top bar).
  Entering or leaving shop mode scrolls by the block's height, so the list
  stays under the finger. Hooks and their 15 s refresh in
  `src/hooks/useShoppingList.ts`, fetch wrappers and `shoppingKeys` in
  `src/lib/shopping/client.ts`, grouping and quantity input in
  `src/lib/shopping/list-view.ts`. Only your own tick can be unticked
  (`canUntick()`): the partner's tick means it is in their basket.
- The merged line (recipes spec, flow 3): `groupShoppingList()` makes
  lines, not rows: the unticked rows of one kind together, ticked rows per
  person who ticked them, kinds matched by name in any case (a queued add
  carries a `local:` kind id). A line shows the total (`formatTotal()`
  over `sumQuantities()`), the dishes (`recipe` on
  `ShoppingListItemJson`) and the brand; ▾ lists `lineEntries()`. The
  line's whole text is its tick button (`lineTickTarget()`), named "Tick
  Milk" / "Untick Milk" (or "Milk, ticked by Anna", disabled, for the
  partner's) by `lineTickLabel()` with the text as its
  description; the end-to-end shopping test finds it by that name. Its
  small text is `lineMeta()` (`list-view.ts`): "added by Anna" only when
  the row's author (`addedById` on `ShoppingListItemJson`) is not you,
  "added 2 times" for a line of several rows; the line delete question is
  `deleteLineQuestion()` (`line-actions.ts`, "Remove Bananas from the list
  (added 2 times)?", Keep / a red Remove). A
  line tick or delete sends the list's own request once per row
  (`sendLineTicks()`, `deleteLineRows()` in
  `src/lib/shopping/line-actions.ts`, hooks `useSetLineChecked()`, scoped
  per kind name, and `useDeleteListLine()`); a tick retries each row
  itself (once after a 5xx, `retryShoppingChange`), since the mutation's
  own retry never sees a row's error; a line of two or more rows
  asks before deleting and has no Undo; one row keeps the delete with Undo.
- Trips (`src/lib/shopping/trips.ts`): `finishTrip()` logs the expense as
  `POST /api/transactions` does (category `Food & Groceries`, the balance
  recompute) or locks an existing one with `lockTransactionForWrite()`,
  then moves the finisher's own ticks onto the trip and makes one line
  per kind and product (`mergeTripRows()` in `src/lib/shopping/trip-lines.ts`,
  quantities summed within g/kg, ml/L or pcs by `sumQuantities()` in
  `src/lib/shopping/quantities.ts`), each row linked to its line through
  `purchaseLineId`, all in one `db.$transaction`; no tick → 409 and nothing
  is logged. A resent `clientId` is answered 200 with the stored trip, and
  so is a finish that failed after its commit went through
  (`savedDespiteError()`, as for entries: `docs/code-map/data.md`). That
  200 also carries `stored` (shop, account, amount, logged or attached),
  since the dialog's values may have changed after the hidden save:
  `tripFinishedMessage()` (`finish-trip.ts`) then names the stored trip. The logged expense keeps
  that id as its own `clientId`, so a resend after an undo (which keeps the
  expense) logs nothing: 409 "Already attached".
  `deleteLine()` and `undoTrip()` put back every linked row.
  The kind's "unspecified" product is inserted there with `createMany({
skipDuplicates: true })` (`ON CONFLICT DO NOTHING` does not abort the
  transaction; seen on `nonprod`). `undoTrip()` and every receipt-line
  write (`src/lib/shopping/lines.ts`) take `lockTripForWrite()` first.
  Undo keeps the expense (a logged one has the trip's `clientId` since
  2026-12-26; nothing tells older ones from attached expenses).
- Receipts: `src/lib/queries/shopping-trips.ts` (`getTripReceipt()` with
  unit prices and the last unit price at another shop in the same
  currency, `getPendingTrips()`, `getAttachableExpenses()`: 2 days),
  `src/lib/shopping/prices.ts` (per kg, L or piece; totals in cents),
  `src/lib/shopping/receipt-form.ts`. Pages `/shopping/trips/[id]` and the
  finish dialog in `src/components/shopping/`; the dialog's rules (the
  account it starts on, from the "+" form's memory; the amount's
  currency; why Finish trip is disabled, offline included) are
  `src/lib/shopping/finish-trip.ts`, and a receipt line's delete asks
  first (`removeLineQuestion()`, `lineRemovedMessage()` in
  `receipt-form.ts`; the toast in `useDeleteLine()`); hooks in
  `src/hooks/useShoppingTrips.ts`. Routes under `/api/shopping/trips`,
  `/api/shopping/lines/[id]`, `/shops` (most recently used first: the
  finish dialog offers six before typing), `/products?kindId=`,
  `/expenses`; their errors go through `handleShoppingError()`. The
  receipt's "Not on the list" form picks kinds like the list's add form (a
  new one asks its category; `addLine` takes `categoryId`).
- Prices (spec flow 5): `/shopping/prices` (every kind by category, priced
  or not: kinds are browsed here, `getPriceIndex()`; kinds without a
  category under `OTHER_ITEMS_LABEL`, "Other items", as on the list),
  `/shopping/kinds/[id]` (its aisle dot from `kindAisle()`; ranked per
  currency and unit base, `?tag=` filter; below them every
  product, and the kind's category, set through
  `PATCH /api/shopping/kinds/[id]`) and `/shopping/products/[id]`
  (history, tags editor; `PATCH /api/shopping/products/[id]`), reading
  `src/lib/queries/shopping-prices.ts` over `rankLatestPrices()`
  (`src/lib/shopping/compare.ts`). The receipt's last price elsewhere is one
  raw `DISTINCT ON` query per receipt (one newest line per kind and unit
  base, no row cap). An expense that pays for a trip stays an expense: `PUT
/api/transactions/[id]` answers 400 to `type: 'INCOME'`.
- Without signal (`src/lib/shopping/offline-queue.ts`, `offline-sync.ts`,
  `queue-store.ts`, `src/hooks/useOfflineQueue.ts`): add, tick and a logged
  finish wait in `localStorage` (`money-manager:shopping-queue:<userId>`)
  when the browser is offline, the request gets no answer, or earlier
  changes still wait (so nothing overtakes them), and are sent in order on
  load, `online`, refocus and every 30 s by `ShoppingQueueSync` in the root
  layout (any signed-in page: the installed app opens on `/dashboard`). A queued add shows under the id
  `local:<clientId>`, in its kind's section (`previewCategory()` in
  `list-view.ts`: offline, the kind suggestions cannot load, so a
  same-named kind on the list gives it); a tick of it waits for the add's
  real id. A 5xx is
  retried, then given up after 5; a 4xx drops the change (a tick's 404/409
  quietly, a finish's kept as a failed draft). A queued finish's change id
  is the trip's `clientId`, which its failed card's "Log as expense" sends:
  a trip saved after all is answered with the expense it logged. A delete of an item the
  server has does not wait (parked): offline nothing is sent, the item goes
  back on the list and `deleteFailedMessage()` (`line-actions.ts`) says it
  stays. A merged line's rows waiting in the queue are cancelled all the
  same, so it then says "some of" the line stays; after a request with no
  answer, which may have gone through, it says "may still be"
  (`sendRowDelete()`). The "Undo" of a delete is an add and does wait
  (`useReaddListItem()`, `src/lib/shopping/readd.ts`), your own tick queued
  behind it; only its first tap counts. The queue covers a list opened before the signal dropped; opening the app with no signal is parked. Sign-out
  clears every user's queue (`queueStore.clearAll()`, memory included)
  once the sign-out request went through, after a confirm when changes
  still wait (`queueStore.waiting()`, a queue held only in memory
  included); a send in flight, in any tab, then saves nothing (the
  store's `generation()`, kept in storage too, changed; `stopped` in
  `flushQueue()`);
  the rules are `signOutAndClear()` (`src/lib/sign-out.ts`). next-auth's
  `signOut()` resolves even when it refused (CSRF token not verified,
  answered `{ url: '…/signout?csrf=true' }`), so `signOutRefused()` reads
  that answer as a failure and the queue stays.
