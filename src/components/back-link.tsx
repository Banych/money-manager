'use client';

import { backLinkLabel, browserCanGoBack } from '@/lib/nav';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useSyncExternalStore } from 'react';

const style =
  'text-link inline-flex min-h-11 items-center gap-1 text-sm font-semibold';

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
  return (
    <a
      href={href}
      className={style}
      onClick={(event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.button !== 0
        )
          return;
        event.preventDefault();
        if (back && browserCanGoBack()) router.back();
        else router.push(href);
      }}
    >
      <ArrowLeft
        aria-hidden
        className="size-4"
      />
      {label}
    </a>
  );
}
