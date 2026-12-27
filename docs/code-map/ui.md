# Screens, forms and the look

Paths are relative to the repository root.

## Modals

- Intercepting-route modals are parallel slots at the `src/app` root:
  `src/app/@newAccountModal/`, `src/app/@editAccountModal/`,
  `src/app/@newTransactionModal/`, `src/app/@editTransactionModal/` (see
  `docs/intercepting-routes.md`). Forms are in `src/components/accounts/` and
  `src/components/transactions/`; mutations in `src/hooks/useAccounts.ts` and
  `src/hooks/useTransactions.ts`. Each hook file also exports its React Query
  keys (`accountsKeys`, `transactionsKeys`). The client itself is
  `createQueryClient()` (`src/lib/query-client.ts`): `refetchOnWindowFocus:
'always'`, because the list hooks' 5-minute `staleTime` would otherwise
  hide a partner's entry on returning to the app. The category lists both forms offer
  are `DEFAULT_CATEGORIES` in `src/constants/categories.ts`.
- Confirms: an `AlertDialogAction` that closes its dialog runs its action
  through `confirmOnce()` (`src/lib/confirm-once.ts`), reset when the
  question opens, never when it closes. The button stays clickable while
  the dialog closes and `isPending` arrives a render late, so a quick
  second tap sent a second delete (issue 214, the receipt line). Dialogs
  that stay open while sending (`preventDefault`, `disabled={isPending}`)
  don't need it. A delete on a details page (entry, transfer, account) is
  the quiet `QUIET_DELETE_BUTTON` (`src/lib/quiet-delete.ts`: red text, no
  fill) below a gap; the red fill is the dialog's own action (Delete; the account's
  Confirm after its typed name), its cancel reads Keep, and an entry's question is `deleteEntryQuestion()`
  (`src/lib/transaction-view.ts`). `useInterceptedModal()` also hands out `setTitle`: the
  "+" form sets the dialog's title from its Expense / Income / Transfer
  toggle (`getTransactionPageTitle()`), and draws it itself as
  `FormPageHeader` on the full page. A modal's `description` is optional
  (without one the title is read aloud as the description). `DialogContent` caps its height at the screen
  (`100dvh` less a margin) and never scrolls itself: its body
  (`data-slot="dialog-body"`, laid out by `bodyClassName`; `className`
  sizes the box) scrolls, so the close button stays put (issue 222). The
  "+" modal's body is `overflow-hidden` too, its form scrolling inside;
  `e2e/dialog.spec.ts` checks both on a 500 px tall screen.

## Shell and dashboard

- `src/app/layout.tsx` → `src/components/navigation.tsx` (no bar on
  `/auth/signin`; top links only when signed in and only from `md` up) →
  `src/components/profile/profile-dropdown.tsx` (the avatar menu: the user's
  name and email as a label, the CSV downloads, sign out; there is no profile
  page). Below `md`, `src/components/mobile-nav.tsx` is a bottom bar with four
  tabs (Home, Spending, Shopping, Report; Accounts is reached from Home's
  accounts widget) and a "+" to `/transactions/new` (the modal), with a
  spacer so pages end above it; the toaster sits above it on phones. The top
  bar from `md` up keeps all five links. Both read `MOBILE_TABS`,
  `DESKTOP_LINKS` and `isActivePath()` from `src/lib/nav.ts`.
- The look (UI redesign, issue 133, spec
  `docs/superpowers/specs/2026-12-05-ui-redesign-design.md`, one PR per
  screen): tokens in `src/app/globals.css` (cobalt `primary`, grey
  `background`, plus `shopping`, `income` and `rise`), Archivo through
  `next/font` with its width axis (`font-stretch` works; defined once in
  `src/lib/fonts.ts`), tabular figures on
  `body`. The font's variable sits on `<html>` and its list ends in
  `system-ui, sans-serif`: its own fallback face is `local("Arial")`,
  which Android lacks, so the first paint fell back to a serif face
  (issue 220). The condensed display face is the `font-display` utility
  (`globals.css`: `font-stretch: 75%`, weight 800), never a hand-written
  `[font-stretch:75%]`; tailwind-merge reads it as a font family, so a
  `font-*` weight passed beside it stays. Category and aisle colours are `src/constants/colors.ts`, looked up
  with `categoryColor()` and `aisleColor()` (`src/lib/colors.ts`), with
  `readableTextOn()` for text on them. Dark mode follows the phone: the dark
  tokens sit under `@media (prefers-color-scheme: dark)`, the `dark:`
  variant is that media query, and `themeColor` is set per scheme in the
  root layout. Text in the primary colour is `text-link` (cobalt in light,
  `#8597FF` in dark, where cobalt on the dark card is 3.5:1); `text-primary`
  stays only on a white chip over the cobalt hero. The dialog scrims keep
  `bg-black/50` on purpose. Use tokens, never Tailwind palette colours, in
  new code; a colour that comes from data (a category, an aisle, an
  account) is an inline style with `readableTextOn()` for its text. To
  check a screen in dark, give Playwright's context `colorScheme: 'dark'`.
  Keyboard focus is a full-strength `ring-ring` (or `outline-ring`) with a
  2 px offset, never `ring-ring/50` (too faint: 2.56:1 light, 1.82:1
  dark); a borderless field that draws its own focus sets
  `focus-visible:ring-0 focus-visible:ring-offset-0`. `globals.css` cuts
  animations and transitions to an instant under
  `prefers-reduced-motion`, and a scripted scroll asks
  `scrollBehavior(browserPrefersReducedMotion())` (`src/lib/nav.ts`).
- The add-transaction form (`create-transaction-form.tsx`) is tuned for
  phones: the amount is a text input with `inputMode="decimal"` that starts
  empty (`parseAmountInput()` takes a comma too), type is a three-button
  toggle (Expense, Income, Transfer), and the last account and per-type category are remembered in
  `localStorage` (`src/lib/transaction-entry.ts`), read after mount. Form
  controls and list-row menus are 44px tall on phones. The edit form
  (`edit-transaction-form.tsx`) shares that amount input through
  `parseEditAmountInput()`, which refuses an empty field: the edit
  validator reads a missing amount as "keep it". After Save the full edit
  page replaces itself with the entry's page (`router.replace`); the modal
  goes back to the page under it. The success toast after an
  add is the form's (`transactionAddedMessage()`, the account's currency),
  handed to `useCreateTransaction({ saved })` so it shows even after the
  modal closed mid-send; the hook itself toasts no success.
- Every date field (the entry and transfer forms, new and edit, and
  Spending's From/To) is `DateTimePicker`
  (`src/components/ui/date-time-picker.tsx`): the day from a calendar
  popover (its button reads "14 Dec 2026", `dayLabel()`), the time from the phone's own `<input type="time">` beside it
  (issue 218: the old hour strip ran 23 to 0 with 36 px buttons). Both are
  shown and set in the `timeZone` prop, so server and browser render the
  same value; the rules are `src/lib/date-time-pick.ts` over `wallTime()`
  and `zonedInstant()` (`src/lib/time-zone.ts`; a wall time the clock
  skips moves forward past the jump). A typed time outside
  `minDate`/`maxDate`, or a cleared one, is refused and the input snaps
  back; a picked day whose time would cross a limit stops at the limit (the
  calendar hides only the days beyond it). Calendar days are 44 px
  (`--cell-size` in `calendar.tsx`, used only here). Two pickers on one
  screen get `timeLabel` (Spending's "From time" and "To time").
- Money entries without signal (spec
  `docs/superpowers/specs/2026-12-10-money-entry-queue-design.md`): a queue
  of their own, not the shopping one (`src/lib/transactions/entry-queue.ts`,
  `entry-sync.ts`, `entry-queue-store.ts`, `entry-client.ts`;
  `localStorage` key `money-manager:entry-queue:<userId>`). The form sends
  each submit with a `clientId` (`entryClientId()`: kept while the values
  are unchanged, so a retap after a 500 that saved is answered with the
  stored entry; fresh after any change, a save or a queue) and queues it
  under that id when offline, on no answer (`EntryNoAnswerError`: failed
  fetch or the 10 s limit) or a 502–504 (`formQueues()`); a 4xx or 500
  stays in the form. Storage refusing, or no session user id, keeps the
  entry in the form (`ENTRY_NOT_KEPT_MESSAGE`): no memory-only queue.
  `useCreateTransaction({ queue })` (the form only) hands an entry with no
  answer to the form's `keep()` (`keepEntry()`, toast and storage only)
  from the mutation's own `onError`: per-call callbacks are skipped once
  the form unmounts, so a modal closed mid-send would otherwise lose the
  entry without a word. The hook sends once, with no React Query retry
  (`ENTRY_SEND_OPTIONS`): that retry waits while the app is offline or
  hidden, so an entry whose signal dropped mid-send sat in memory only, and
  could go out after a sign-out. A submit with the values of the entry just saved
  or queued, within 2 s (`isRepeatTap()`), is a double tap and dropped.
  The shopping page's "Log as expense" still toasts, and sends the failed
  trip's own id as the `clientId` (`failedTripExpense()`), so a second tap
  after a hidden save, or after a reload, logs nothing twice, nor does a
  tap on a trip that was saved after all. `EntryQueueSync` (root layout) sends on mount,
  `online`, refocus and every 30 s, only when `getSession()` is the
  queue's user (resends are keyed by author); each waiting entry once a
  run, a 5xx counted without holding back the rest, given up on the fifth
  as "may have been saved" (Try again keeps the id), a 4xx as "not saved";
  both shown in its banner with Dismiss. Every write is a read-modify-write
  of storage, and an empty queue removes its key, so a send settling after
  a sign-out's clear writes nothing back. Sign-out counts and clears both
  queues (`entryQueueStore.waiting()`, `clearAll()`). An entry the form is
  still sending is in no queue: the confirm counts it by its mutation key
  (`createEntryKey`; this tab's sends only), and with no answer after a clear, in any tab,
  `keepEntry()` drops it and the toast says so
  (`ENTRY_SIGNED_OUT_MESSAGE`; the store's `generation()`, shared with the
  shopping queue through `src/lib/queue-generation.ts`). Waiting entries are
  not drawn into the lists (parked).
- Home is `/dashboard` (`src/app/dashboard/page.tsx`, the redesign's Home
  PR), a server page over `getCategoryTotals()` for this month,
  `getTransactionTotals()` for last month up to the same day,
  `getBalanceTotals()`, `getAllTransactions({ limit: 3 })` and
  `getShoppingCardRows()` (`src/lib/queries/shopping.ts`, summed by
  `summarizeShoppingCard()` in `src/lib/shopping/home-card.ts`). Components
  in `src/components/home/`; every rule (hero currency, comparison, bar,
  entry dates, refresh) is in `src/lib/home.ts`. The hero's currency is the
  one with the most expense entries this month, not the largest total
  (amounts in two currencies don't compare); `?currency=` switches it.
  `RefreshOnChange` re-renders Home after a saved change and on refocus:
  a change saved in the "+" modal needs a refresh on returning, since
  `router.back()` restores the Home rendered before it (seen 2026-12-06).
  The landing page (`src/app/page.tsx`, one sign-in button, a card per
  feature in `FEATURES`) and the
  sign-in page list only features that exist. Add a feature to them when it
  ships, not before.
- Spending is `/transactions` (the redesign's Spending PRs):
  `src/app/transactions/page.tsx` → `src/components/spending/` (the page
  client, `filter-chips.tsx` and `week-strip.tsx`).
  Entries are grouped by the day in the phone's zone; each day header is
  the whole day's total per currency from the server, never the rows
  loaded so far: `getAllTransactions({ timeZone })` and
  `GET /api/transactions` add `days` for the days a page touches (one
  unpaged read of those days under the list's own `where`, summed in
  `Decimal`). Every filter goes through `transactionListWhere()`
  (`src/lib/queries/transactions.ts`), shared by the page, the route and
  the day totals. The rules (day labels and groups, the total line, chips,
  URL params) are `src/lib/spending.ts`. The filters live in client state
  and reach the URL through `history.replaceState`, so a filter change
  fetches from the API without a server render. The row is
  `src/components/transactions/entry-row.tsx`, shared with Home's latest
  entries and the account page; the day sections are
  `src/components/transactions/day-groups.tsx`, the totals of loaded pages
  `mergeDayTotals()`. While a filter is set, a line above the days gives
  the whole filtered list's count and per-currency totals
  (`listTotalLine()`): page 1 of `getAllTransactions({ withTotals: true })`
  carries `totals` (`sumTotalsWhere()`, the helper
  `getTransactionTotals()` uses too), transfer sides left out household-wide
  as in the day totals; the page and `GET /api/transactions` ask for them
  only while a filter is set (`isFiltered()`), never for the account page
  (`accountId`). "Transfers left out" follows the count only when the
  filters show sides (no type, no "No category"). "No category" in the category picker is
  `uncategorized=1`: `category` null or `''`, transfer sides left out
  (a side has no category), winning over `category` if both arrive.
- The week strip on top of Spending: one week, Monday to Sunday in the
  phone's zone (`weekStart()`, `weekRange()` in `src/lib/time-zone.ts`),
  from `getWeekTotals()` (`src/lib/queries/transactions.ts`: one read of
  the week under `transactionListWhere()`, summed per day, currency and
  category in `Decimal`; income under the Income filter or an income-only
  category, else expenses: `weekStripType()`) via
  `GET /api/transactions/week?week=YYYY-MM-DD` (any day, read as its
  Monday) and `useWeekTotals()`. Its rules (label, bars, currency pick,
  swipe, the jump, the empty week) are `src/lib/spending-week.ts`. A week with
  nothing in the strip's currency shrinks to its header ("Nothing yet this
  week", or "Nothing spent" for a past one: `weekIsEmpty()`,
  `emptyWeekText()`), and a past day with nothing gets a baseline
  (`isEmptyPast`), unlike a day still to come. The week sits in
  `?week=` next to the filters, left out for this week. A swipe changes
  only the strip; tapping a day fetches list pages until its group
  (`id="day-YYYY-MM-DD"`) is loaded, then scrolls to it. Pointer-event
  swipes work with a mouse in Playwright (`page.mouse`). A page left open
  across Monday midnight asks the server for the new week (on refocus and
  every minute, once per server week) and moves a strip left on the old
  week (`followCurrentWeek()`).
- Time zone: the phone's zone decides days and months on new screens. The
  root layout's `TimeZoneSync` keeps a `tz` cookie on
  `Intl.DateTimeFormat().resolvedOptions().timeZone` (a first visit
  renders once more in it); server pages read it with
  `getRequestTimeZone()` (`src/lib/time-zone-server.ts`), which falls back
  to UTC. Month bounds are `zonedMonth()` and `sameDayLastMonth()`
  (`src/lib/time-zone.ts`, plain `Intl`: dayjs's `.tz().startOf()` keeps
  the starting offset across a clock change); a day is `localDay()` and
  `dayRange()`, which starts at the clock's jump where midnight is skipped
  (Havana 2026-03-08). A headless browser runs in the host's zone and
  `TimeZoneSync` rewrites the cookie to it: give Playwright's context a
  `timezoneId` to check another zone. The report's months are the
  phone's too (`parseMonth(param, now, zone)` over `monthRange()`). Dates a
  server page renders through a client component take the request's zone
  passed down as a prop (`transactionWhen()`, `DateTimePicker`'s
  `timeZone`, and in shopping `formatShort()` and `formatShortDateTime()`
  in `src/lib/date.ts`, which require it):
  without it the server prints in its own zone and the browser in the
  phone's, and React fails hydration with error 418 (seen 2026-12-06 on
  the three transaction pages).
- Installing: `src/app/manifest.ts` (standalone, starts at `/dashboard`;
  one Android long-press shortcut, "Add expense", to
  `/transactions/new?type=EXPENSE`; the iPhone's Shortcuts-app stand-in and
  why there is no widget are in `docs/phone-shortcuts.md`),
  icons drawn with `next/og` (`src/app/icon.tsx` → `/icon/192` and
  `/icon/512`, on first request and cached a year, unhashed;
  `src/app/apple-icon.tsx`, built ahead; the drawing is
  `src/lib/app-icon-image.tsx`), and `appleWebApp` and `themeColor` in the
  root layout (`APP_ICON_BACKGROUND`, the redesign's cobalt `#1F3BD9`, in
  light mode; the dark ground `#111318` in dark; the manifest's
  `background_color` is the ground `#F4F5F7`). The layout's metadata sets
  no `icons`: an `icons` object
  replaces the file-based icons and drops the apple-touch-icon link (seen
  2026-12-02 with `next start`). Vitest loads `.tsx` since 2026-12-14
  (`oxc.jsx.runtime: 'automatic'` in `vitest.config.mts`); `icon.tsx`'s
  shared values stayed in `src/lib/app-icon.ts` (`icon.tsx` itself was not
  tried: it imports `next/og`).
- Loading: `loading.tsx` on `/dashboard`, `/transactions`, `/reports`,
  `/transactions/[id]` and its `edit`, drawing the shapes in
  `src/components/loading/page-skeletons.tsx`; `/transactions/new` keeps
  its own. A child route without its own inherits Spending's. The report's
  month and currency links and Home's currency chips are plain `<a>` full
  page loads, so they show the outline too: as `Link`s that change only the
  search part of a page with a `loading.tsx`, Next 15.5's client router
  often never switched to the answer (2026-12-23, `next start`: 2 of 10
  "previous month" taps landed on 15.5.29, 7 of 10 on 15.5.31). The
  menus' links are `SectionLink`
  (`src/components/section-link.tsx`), which does the same for a tap on
  Report or Home while that page is open (5 to 9 of 10 landed before), and
  for a tap on Spending while it is open: its filters and week are read from
  the address only at mount, so a client navigation cleared the address and
  left the list filtered. Don't turn
  them back into `Link` without `e2e/loading-feedback.spec.ts`, which taps
  each kind several times and fails on a client navigation. The cost: from
  the tap until the server's first byte nothing on the page changes (the
  dimming of issue 220 went with the `Link`s), and the outline comes after
  that. While the session loads,
  the top bar shows an avatar-sized blank, not "Loading..."
  (`topBarAccount()` in `src/lib/nav.ts`). The report's and the edit
  form's outlines are checked against their pages by
  `e2e/loading-shapes.spec.ts`, which catches an outline on a full load
  with JavaScript off (nothing swaps the streamed page in); a form field
  added or removed needs `ENTRY_FORM_CONTROLS` changed too.
- Tab titles: every full page sets a title of the form "Page - Money
  Manager" (`metadata`; `generateMetadata` on `/accounts/[id]`; the auth
  layout for sign-in), entries, recipes and receipts by kind, not by name;
  the root layout's bare "Money Manager" is the landing page's. The modal slots
  set none. `e2e/pages.spec.ts` checks the tabs' titles.
- Errors: `src/app/error.tsx` (below the root layout; "Try again" runs
  `router.refresh()` then `reset()`, so a server render is retried too) and
  `src/app/global-error.tsx` (the root layout itself failing; its own
  `<html>`, which carries the font variable too, or it renders in Tailwind's
  default stack; a 500 checked 2026-12-13 by making the layout throw on a
  cookie, on a dynamic page: `/` is prerendered). Both show only the error's digest, never its message.
- Money is shown with one formatter, `formatMoney(amount, currency)`
  (`src/lib/format-money.ts`): the symbol from `currencySymbols`
  (`src/constants/accounts.ts`, else the code), thousands separators, always
  two decimals. It takes a number, so a `Decimal` goes through
  `moneyToNumber()` first. A negative shows a true minus (U+2212, `MINUS`),
  never a hyphen; an amount signed by its direction (an entry, a day total,
  money in and out) goes through `formatSignedMoney(amount, currency,
'in' | 'out')`, never a `'-'` glued before `formatMoney()`. CSV does not
  use either.
- Accounts is `/accounts` (the redesign's Accounts PR), a server page over
  `getAccountsOverview()` (`src/lib/queries/accounts.ts`, three reads: the
  accounts, every entry since the first of 30 days, and each account's
  newest entry up to today) and `getBalanceTotals()`, grouped by currency.
  Each day's closing balance is worked back from the stored balance by
  `dailyBalances()` (`src/lib/transactions/daily-balances.ts`), so a
  future-dated entry is in the balance figure but not yet in the line.
  "Last entry" comes from the entries, never `lastActivity`: that column
  defaults to the account's creation and counts future-dated entries. The
  rules (colour from the id over `ACCOUNT_PALETTE`, the line's points, day
  ends in the phone's zone, the last-entry label) are
  `src/lib/accounts-view.ts`; the row is
  `src/components/accounts/account-row.tsx`. It mounts
  `RefreshOnChange page="/accounts"`, so an account added in the modal
  shows on return.
- The account page, `/accounts/[id]` (the redesign finish, PR B): a server
  page over `getAccountOverview()` (the list's three reads narrowed to one
  account) and `getAccountMonthTotals()` (this month in the phone's zone,
  money in and out, no percentage), then `AccountEntries`
  (`src/components/accounts/account-entries.tsx`): the account's entries by
  day through `GET /api/transactions?accountId=`, the household list with
  `accountId` in `transactionListWhere()` and in the cache key
  (`infiniteListKey()`, so it never shares an entry with Spending), and
  "Show more". It mounts `RefreshOnChange` with its own path.
- The transaction page, `/transactions/[id]`: server-only (no client
  component prints a date, so no hydration mismatch), the date through
  `transactionWhen()` (`src/lib/transaction-view.ts`) in the phone's zone,
  `RefreshOnChange` with its own path so an edit in the modal shows on
  return. Back links on detail pages are `BackLink`
  (`src/components/back-link.tsx`); with `back` it goes back only when
  `browserCanGoBack()` (`src/lib/nav.ts`: the Navigation API's
  `canGoBack`, which counts only this site's entries, else
  `history.length > 1`), else to its `href`. It takes no label: the
  server render and hydration name the place its `href` goes to
  (`backLinkPlace()`: "Spending", "Accounts"…, the top bar's names), and
  the browser switches it to "Back" right after when there is a page to go
  back to (`backLinkLabel()` through `useSyncExternalStore`; a reload or a
  tap from Home shows the place for about a frame). Forms' back arrow and
  Cancel, `BackButton` (`src/components/back-button.tsx`), go back only
  when `browserCanGoBack()`, else replace the page with `fallbackHref`
  (`/dashboard`): a form opened from a home-screen shortcut has no page
  behind it. The count of saved changes is
  `src/lib/change-count.ts`: `ChangeCounter` (root layout) adds every
  successful React Query mutation, on any page, and `flushShoppingQueue()`
  every change the offline queue sent (plain `fetch`es the mutation cache
  never sees; counted even when the run throws partway). A mutation that
  can answer "queued" says so in `meta.onlyQueued` (`onlyQueued` in
  `offline-queue.ts`), and such a success is not counted: the queue's
  send counts it; `RefreshOnChange` keeps, per page, the count it last showed
  (`pageIsStale()`), so a page `router.back()` restores after a change
  saved elsewhere renders again, and refreshes a page on screen through
  `onSavedChange()`. With no signal the refresh waits for the `online`
  event (`src/lib/refresh-when-online.ts`), as does Spending's new-week one:
  a `router.refresh()` whose fetch fails loads the page in full and drops an
  open form, so a new automatic refresh goes through it too.
- The monthly report, `/reports` (`src/app/reports/page.tsx`, the
  redesign's Report PR; `?month=YYYY-MM` in the phone's zone from
  `parseMonth()` in `src/lib/month.ts`, `?currency=`): one currency at a
  time (chips above the cobalt hero, the most expense entries first), the
  hero with month arrows, spending by category, income and what is left;
  expense categories ranked with their change against last time (the month
  in progress against last month by the same day, a past month against the
  whole month before; "new" when nothing then); income by category; the
  six-month trend (`src/components/reports/`). Rules in `src/lib/report.ts`.
  Every figure is `getCategoryTotals()` (a `groupBy` with the transaction
  list's `where` for those dates, summed in `Decimal` by
  `sumCategoryGroupsByCurrency()` in `src/lib/transactions/totals.ts`), run
  once per trend month plus once for the same-day comparison. Each
  category row, "No category" included (as `uncategorized=1`), links to
  `/transactions` with the same type, category, currency and dates
  (`reportListHref()`, `src/lib/report-link.ts`), so its total equals that
  list's total line. The list's `currency` filter (the account's)
  exists for these links only: `getAllTransactions()` and
  `GET /api/transactions` apply it; Spending shows it as a removable
  "EUR only" chip, with no control to set it.
