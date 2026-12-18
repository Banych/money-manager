# Add expense from the home screen

A web app cannot put a widget on either phone's home screen (only native
apps can), so these are the closest one-tap ways into the add form. Both
open `/transactions/new?type=EXPENSE`, the "+" form as its own page; after
Save it stays open, empty, for the next entry, and its back arrow goes to
Home when there is no page to go back to.

## Android (installed app)

Long-press the Money icon and tap **Add expense**. Most launchers also let
you drag that entry onto the home screen as its own icon.

The shortcut comes from the app's manifest (`src/app/manifest.ts`). Chrome
reads the manifest of an installed app again only now and then, so an app
installed before the shortcut shipped may not show it yet: remove the app
and install it again from Chrome (`money-manager-simple.vercel.app`, menu,
**Install app**).

## iPhone (Shortcuts app)

iOS has no long-press menu for web apps, so the built-in Shortcuts app
opens the form instead:

1. Open **Shortcuts**, tap **+**, **Add Action**, and pick **Open URLs**.
2. Set the URL to
   `https://money-manager-simple.vercel.app/transactions/new?type=EXPENSE`
   and rename the shortcut "Add expense".
3. For an icon: the shortcut's share button, **Add to Home Screen**. For a
   widget: long-press the home screen, **Edit**, **Add Widget**,
   **Shortcuts**, and pick "Add expense".

It opens in Safari, not the installed app, and iOS keeps their sign-ins
apart: the first time, the form sends you to sign in with Google and then
back to the form. Menu names can differ between iOS versions; these steps
are not yet tried on the family's iPhone.
