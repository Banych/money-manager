# UI/UX pass: what to change on the screens (proposal)

Date: 2026-12-10. Status: **decided 2026-12-11** (see "Rulings" below);
batch 1 is merged (PRs 207 and 211, the second on 2026-12-12; item 6 took
a confirm, not Undo), and ruling 3 with it (PR 208). Written overnight
from the parking-lot row of 2026-12-07 ("a proper UI/UX finishing pass"),
for Vlad to pick from in the morning. It builds on the UI redesign
(`docs/superpowers/specs/2026-12-05-ui-redesign-design.md`) and its
finishing pass (`docs/superpowers/specs/2026-12-06-ui-redesign-finish-design.md`):
same tokens and the same screens, with no new screen. A few items add a
control to a screen that exists (Undo after an add, "Today" and
"Yesterday" chips, a filter on Prices), and some rework the layout of
screens the redesign kept at tokens only; decision 5 asks about those.

## How this was made, and what it cannot say

- Three Opus reviewers each read one part of the app from the code (pages,
  components, the rule modules in `src/lib`, the tokens): money screens
  (Home, Spending, the entry page, the report, the "+" form); accounts,
  transfers and the app shell; shopping, recipes and prices. Each was asked
  to judge as a product designer and front-end engineer would (hierarchy,
  phone ergonomics, 44px targets, empty, loading and error states, feedback
  after an action, copy, consistency, accessibility, dark mode) and to
  propose small, concrete changes.
- **Nobody looked at a screen.** There was no signed-in browser overnight.
  Anything that depends on how it feels or how long it takes is marked
  _device check_.
- These claims were checked against the code by hand before writing them
  down: the account create form only resets on success
  (`add-account-form.tsx`, `onSuccess: form.reset()`); the edit form's type
  select is a bare `onValueChange={field.onChange}` with no category reset;
  the finish dialog's account starts as `''`; `transactions/new` is the only
  route with a `loading.tsx`; a receipt line's delete has no success toast
  (`useDeleteLine`); the modal error boundary listens to every `window`
  `error` event; both account forms read the balance with
  `parseFloat(...) || 0` on a `type="number"` field. The rest is the
  reviewers' reading, with file and line given so it can be checked.

## What every proposal shares

- Tokens only, no Tailwind palette colours; data colours stay inline with
  `readableTextOn()`.
- No change to what a screen is for. Every item is a change to a screen that
  exists, sized S (under an hour), M (a few hours) or L.
- Priority: **P1** hurts weekly use or shows a wrong figure, **P2** is
  noticeable polish, **P3** is nice to have.

## Decisions waiting for Vlad

1. **Which batches to build**, and in what order. The recommendation is
   batch 1 first, as its own PR, before the family trial's next weeks.
2. **The edit form can save a wrong figure** (batch 1, item 2). It is a bug,
   not polish: switch an expense in "Food & Groceries" to Income and the
   category field goes blank while the save still sends "Food & Groceries",
   so the report's income list gains a food row. (That the field shows
   blank is read from the code, not seen: _device check_.) Fix it now as a
   bug, ahead of the rest?
3. **The typed name on account delete** (batch 3, item 5): today it is asked
   only for names longer than 12 characters (a length rule in
   `delete-account-button.tsx`), so "Revolut Savings" needs it and "Caixa"
   does not; for short names the server's zero-balance rule is already the
   only guard. Ask it for every account, for none, or leave the length rule?
4. **Edit account without a balance field** (batch 3, item 6): corrections
   would go only through the bank check's "Set the balance". Keep the field?
5. **Reopen the redesign's "tokens only" rule for some screens?** The
   redesign spec's non-goals keep the add and edit entry forms, recipes,
   prices, receipts, sign-in and landing pages at its tokens, with no layout
   rework, and the finishing pass kept that. These items rework layout there:
   batch 1 item 2 (a toggle on the edit form), batch 3 item 1 (date chips on
   both entry forms), batch 4 items 2, 3, 5 and 6 (receipt footer, Prices
   filter, add to list, recipe editor), batch 4 item 9 (the receipt line)
   and batch 5 item 9 (the landing page). Restyles on those screens reach
   past the rule too: batch 2 items 1 (44px controls on the edit entry
   form), 2 (the Cancel button on both entry forms), 6 (the "+" modal's
   description made screen-reader only), 5 (back links on the shopping
   sub-pages) and 8 (cards and empty states on recipes, the receipt, kind
   and product pages). Batch 1 item 2's bug fix does not
   need the toggle: resetting the category on a type change in the
   existing select is enough.

### Rulings (Vlad, 2026-12-11)

All five recommendations accepted:

1. **Batches:** batch 1 as two PRs, money first (items 1, 2 and 7, plus
   ruling 4), then shopping and waits (items 3–6). Batches 2–5 stay in the
   parking lot until an item is moved into scope.
2. **Wrong category on edit:** fixed in the money PR by resetting the
   category with `categoryForType()` when the type changes, in the existing
   select; no toggle.
3. **Typed name on account delete:** asked only when the account has
   entries, and the dialog says how many go with it (deleting an account
   deletes its entries: `Transaction.account` is `onDelete: Cascade`). The
   12-character rule goes. Its own PR, after the money one.
4. **Edit account's balance:** no longer a field. It shows as text with a
   way to the bank check's "Matches bank?"; "Set the balance" there is the
   one correction path (asks first, records the check). `PUT
/api/accounts/[id]` still takes a balance.
5. **"Tokens only":** kept; each item moved out of the parking lot reopens
   only its own screen.

## Batch 1: fixes that hurt weekly use (P1)

| #   | Screen                                                                                  | Now                                                                                                                                                    | Change                                                                                                                                                          | Effort |
| --- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1   | New account (modal and page), `src/components/accounts/add-account-form.tsx:46-50`      | After "Create Account" the toast shows, the form goes blank and the modal stays open, so it looks unsaved, and typing the name again makes a duplicate | Close the modal on success as the edit form does (`useInterceptedModal()`, `modal?.onClose()`); on the full page go to the new account                          | S      |
| 2   | Edit entry, `src/components/transactions/edit-transaction-form.tsx:107-110`             | Changing the type keeps the other type's category (blank on screen, read from the code: _device check_; still saved)                                   | The add form's Expense/Income toggle, and its `categoryForType()` rule on change                                                                                | S      |
| 3   | Home, Spending, Report, entry page                                                      | No `loading.tsx`: a tab tap leaves the old screen up with no sign until the database answers                                                           | A `loading.tsx` per route shaped like the page (hero block, tiles, rows), `bg-muted animate-pulse motion-reduce:animate-none`. _Device check_ for the real wait | S      |
| 4   | Finish trip, `src/components/shopping/finish-trip-dialog.tsx:65`                        | "Paid from" is empty on every trip; the amount has no currency; a disabled "Finish trip" gives no reason                                               | Start on the account the "+" form remembers (`LAST_ENTRY_KEY`); "Amount paid (PLN)"; a line under the button saying what is missing                             | S      |
| 5   | Shopping list row, `src/components/shopping/shopping-list-line.tsx:65-112`              | Only the 44px box at the left ticks; tapping the name does nothing (a tile ticks anywhere)                                                             | The whole text area ticks; trash and ▾ stay separate targets                                                                                                    | S      |
| 6   | Receipt line delete, `src/components/shopping/receipt-line-row.tsx:96-105`              | One tap removes the line and its typed price, items go back on the list, no message                                                                    | A toast "Removed milk from the receipt; it's back on the list" with Undo (or a confirm)                                                                         | S      |
| 7   | Account balance fields, `add-account-form.tsx:121-128`, `edit-account-form.tsx:148-155` | `type="number"` with `parseFloat(...) \|\| 0`: clearing puts 0 back, a leading minus (a credit card's debt) becomes 0                                  | The bank check's input: `inputMode="decimal"` text read with `parseBankFigure()`, hint "A minus for money owed"                                                 | S–M    |

## Batch 2: one look for forms and buttons (P2)

1. **44px controls on the older forms.** The edit entry form and both
   account forms are `h-9`; the add form and the transfer form are `h-11`.
   Same classes everywhere. (S)
2. **Cancel says what it is.** `BackButton` (`src/components/back-button.tsx:24-31`)
   is announced as "Close modal" even when it shows "Cancel" and even on a
   full page; it is 32px; on a full page in the installed app with no
   history, `router.back()` does nothing. Make Cancel an outline button,
   `min-h-11`, no icon, closing the modal or following `BackLink`'s rule;
   `aria-label` only when there is no visible label. (S)
3. **Destructive actions look destructive and sit quieter.** "Delete 3" on a
   list line, a recipe's Delete, "Undo trip" and the transfer's Delete
   confirm are cobalt; the entry page's red full-width "Delete Transaction"
   sits right under Edit. Confirm buttons in the destructive colour and
   named ("Delete recipe", "Undo trip"); the page-level delete a ghost
   button in the destructive colour. (S)
4. **The account pages take the new frame.** `/accounts/new` and
   `/accounts/[id]/edit` still have the old bold title and the subtitle
   "Create a new account to track your finances"; copy the transfer edit
   page's frame (`BackLink`, `PageHeading`, the form in a card). Modal
   titled "New account". (S)
5. **Back links on shopping sub-pages** (kind, product, recipe pages,
   receipt) are muted `text-sm` with a ~20px target; use `BackLink`. (S)
6. **Sentence case and "entry" everywhere.** "Transaction Type", "Create
   Account", "Save Changes", `Account "X" created successfully!`, "Loading
   transaction form..." next to the redesign's "Edit account", "Move money".
   Toasts "Entry saved", "Account added"; placeholders "e.g. Biedronka",
   "e.g. Revolut, Cash"; one ellipsis character. The "+" modal's description
   becomes screen-reader only, which gives the amount ~50px back when the
   keyboard is up. (S)
7. **Spending's title** uses `PageHeading` like the other tabs. (S)
8. **Cards and empty states on the older shopping screens.** Recipes, the
   recipe page, the receipt, kind and product pages still use `rounded-lg`
   cards and grey uppercase headings; "No recipes yet." and "No receipts
   waiting…" are plain text. `rounded-2xl`, `AisleHeading`, and
   `EmptyState` with an action. (S)

## Batch 3: flows (P2)

1. **"Today" and "Yesterday" chips** above the date field in the "+" and
   edit forms; the field shows the entry page's format ("Wed 9 Dec 2026,
   18:42") instead of "2026-12-09 18:42"; minutes in 5-minute steps, 44px
   (`src/components/ui/date-time-picker.tsx`). Logging yesterday's shop is
   today the slowest step of the add flow. (M)
2. **Undo on "Expense of €42.10 added."** (the add form's toast): a wrong
   account or a double tap is today five steps to fix. (S)
3. **The modal's error boundary catches only the form's own errors.** It
   listens to every `window` error, so any stray error on the page replaces
   a half-typed entry with "Something went wrong with the modal."
   (`src/components/ui/intercepted-modal.tsx:35-67`). A real React error
   boundary. _Device check_ for whether stray errors fire in practice. (S)
4. **Account page: actions near the top.** Move money and Edit as a row under
   the balance; the bank check shows the last 3 checks with "All checks (n)";
   Delete stays at the bottom. Today Edit is below up to 20 checks and 20
   entries. (M)
5. **Account delete.** With a balance, the dialog says "Caixa still holds
   €120.00. Move it to another account, or set the balance to 0, before
   deleting." with only Close. Today a long name must be typed first (see
   decision 3), and then the same error shows twice, in the dialog and as a
   toast. (S–M)
6. **Edit account's balance.** Shown as text with a link to "Matches bank?"
   instead of a live field next to the name. Changing that field changes the
   opening balance (the form says so under it), with no confirm and no
   record, unlike the bank check's "Set the balance". Decision 4. (S)
7. **The bank check form gets Cancel.** Once opened, it closes only by saving
   or leaving the page. (S)
8. **Transfer edit and delete say what happened** ("Transfer saved",
   "Transfer deleted"; creating one already toasts). (S)
9. **The entry delete confirm names the entry:** "Delete this entry?
   Biedronka, −€42.10, will be removed and Cash goes back up by €42.10."
   (S)

## Batch 4: shopping polish (P2–P3)

1. **Shop mode starts the list higher**: while shopping, hide the "Brand,
   quantity and note" toggle and move Rows/Tiles into two icons on the tabs
   row. _Device check_ for how far down the first aisle starts today. (S)
2. **A sticky receipt footer**: "Items 84.20 / Paid 86.00 · −1.80" and Done,
   above the bottom bar, so the sum is visible while typing prices. (S–M)
3. **Prices gets a name filter** like the Recipes tab's
   (`filterRecipes`); finding "milk" today means scrolling every kind. (S)
4. **Visible field labels** for Brand and Variant on the list's add form
   (placeholders "Brand, e.g. a new one" and "e.g. marinated",
   `add-list-item-form.tsx:322,333`) and on the receipt's lines
   (`placeholder="Brand"` and "e.g. marinated", `receipt-line-row.tsx:130,138`,
   and the same two placeholders in `add-receipt-line-form.tsx`, the receipt's
   "Not on the list" form). (S)
5. **Add to list from a recipe**: the "Add N items" button sticky; − and +
   around servings; a bigger checkbox. (S)
6. **Recipe editor**: Up and Down move into a menu, so the ingredient name
   field is not ~150px wide on a 375px phone. (P3, S)
7. **A tap on the partner's tile** says "In {name}'s basket" (the partner's name) instead of
   nothing. (P3, S)
8. **"added by …" only for the partner's adds**, not your own. (P3, S)
9. **A shorter receipt line** (`src/components/shopping/receipt-line-row.tsx:108-184`).
   Today each line shows its name and unit price, optional product chips,
   Brand and Variant side by side, then Quantity, Unit and Price on one row,
   and Save when something changed; the price is the last field. Put Price
   first on that row, Brand and Variant behind a "Brand…" disclosure (open
   when the line has a brand), `enterKeyHint="next"` on the price.
   _Device check_ for how long a 20-line receipt is. (P2, M)

## Batch 5: report, Home, Spending and the shell (P2–P3)

1. **Spending's filter chips**: a set category shows twice (inside the
   select chip, drawn as off, and as a removable chip); "Dates" looks off
   while set; the From and To pickers ask for hours and minutes. Draw set
   chips as on, one place per filter, dates without the time.
   (`src/components/spending/filter-chips.tsx`) (P2, S)
2. **The six-month trend shows amounts** ("€1.2k" above each column); today
   the totals are only in `aria-label`. (P2, S)
3. **The bottom bar is there on first paint**: pass the server session to
   `SessionProvider`, so the tabs and "+" do not pop in after
   `/api/auth/session` answers; an empty avatar circle instead of
   "Loading...". _Device check_. (P2, M)
4. **Home's comparison copy**: "€12.00 more than November" instead of
   "€12.00 over"; "Nothing spent by this day in November"; the report's
   empty month names the month. (P3, S)
5. **The active tab** is bold with a cobalt bar, not colour alone, and
   `/accounts` and its pages light Home on the phone's bottom bar (today no
   tab is lit there; the desktop top bar already lights Accounts). (P3, S)
6. **Reduced motion**: nothing in `src` reads it. `motion-reduce:animate-none`
   on pulses and spinners, an instant scroll for the week strip's jump, and
   one `prefers-reduced-motion` rule in `globals.css` for the dialog
   animations. (P3, S)
7. **The profile button** is a 32px avatar whose only name is the user's
   name; a 44px button labelled "Account menu". (P3, S)
8. **Error pages**: "Go to Home" (the app no longer says "dashboard"),
   `min-h-11` buttons, and `global-error.tsx`'s Try again reloads the page.
   (P3, S)
9. **The landing page**: one "Sign in with Google" instead of five sign-in
   buttons, and the four feature cards as a plain list. The redesign kept
   this page at tokens only, so this reopens it (decision 5). (P3, S)

## Keep these

- **The add form's phone tuning**: the amount focused with a decimal pad,
  a comma accepted, the last account and per-type category remembered.
- **Correct money at a glance**: whole-day totals from the server, a true
  minus, transfer sides in a neutral colour, currencies never added together.
- **The Accounts list**: grouped by currency, one 64px tap target per row,
  every colour mark with a text label beside it.
- **The bank check**: the app's figure from the server, plain result text,
  two ways to fix a gap (the missing entry prefilled, or "Set the balance"
  with a confirm).
- **Shop mode**: the cobalt "N of M" block, the thin bar on scroll, the list
  held under the finger, the partner's basket collapsed, the sticky "Finish
  trip".
- **The offline wording**: "N changes waiting to send" with Send now, and a
  failed finish offered as "Log as expense".
- **Fresh data on return** (`RefreshOnChange`): the partner's entries show
  without a manual refresh.

## Device checks before building

- How long the Home, Spending and Report waits are on mobile data (batch 1,
  item 3).
- The finish dialog's button with the keyboard open, on both phones.
- Text on the yellow and light aisle colours on tiles, and the yellow waiting
  banner in dark mode.
- How far down the first aisle starts in shop mode, and whether the thin
  progress bar sits right under the top bar.
- Whether stray `window` errors reach the "+" modal in practice.
- The bottom bar's pop-in on a cold open of the installed app.
