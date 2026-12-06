# No separate iPhone pass

Date: 2026-12-04. Decided by Vlad. Milestone 1 of `docs/family-plan.md`
(fast entry on a phone, install to the home screen, monthly report) had left
checks open for the iPhone.

## Context

The fast-entry and install checks passed on Android, and the monthly
report's on Android and desktop, on 2026-12-03. The same checks were still open for the iPhone: the fast-entry
and monthly-report boxes, the install from Safari, and Google sign-in from
the installed app (the plan's one unverified iOS risk). That kept the
fast entry on a phone issue (#42) and the monthly report issue (#44) open
five days before the milestone's due date.

## Decision

No separate iPhone pass. The app is a web page that should look and work the
same in every browser, so a check that passed on Android and desktop counts
as passed. The iPhone is used for real during the dry run and the trial; if
something comes up there, the issue it belongs to is reopened or a new one is
filed.

## Consequences

- The fast-entry (#42) and monthly-report (#44) issues close on the Android and desktop results; their iPhone boxes
  are dropped from `docs/browser-checks.md`, as are the install-to-the-home-screen
  (#43) ones.
- Sign-in from the app installed on an iPhone stays unverified until Vlad's partner
  installs it. If it fails, the install section of the plan is reopened; note the page it
  ends on and any `error=` value (a separate cookie store on iOS would more
  likely show `error=OAuthCallback` than a quiet sign-out) in a findings note
  before changing anything.
- The plan's "Both must install and work" still holds as the goal; only the
  pre-trial check on the iPhone is skipped.

## Update 2026-12-06

The dry run discharged the open iPhone check: the partner installed the app
on the iPhone and signed in from it, and logged 3 transactions (Vlad's
report). Nothing was reopened.
