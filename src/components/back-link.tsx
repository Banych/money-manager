'use client';

import { canGoBack } from '@/lib/nav';
import { ArrowLeft } from 'lucide-react';
import { useRouter } from 'next/navigation';

const style =
  'text-link inline-flex min-h-11 items-center gap-1 text-sm font-semibold';

/**
 * A detail page's "← Accounts" or "← Back" link. With `back`, it returns to
 * the previous page when there is one and goes to `href` otherwise.
 */
export default function BackLink({
  label,
  href,
  back = false,
}: {
  label: string;
  href: string;
  back?: boolean;
}) {
  const router = useRouter();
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
        if (back && canGoBack(window.history.length)) router.back();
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
