'use client';

import { needsFullLoad } from '@/lib/nav';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';

/**
 * A menu's link to a section. A tap on the section already open can change
 * only the search part ("Report" from an older month, "Spending" from a
 * filtered list), and there it loads the page in full: see
 * `needsFullLoad()`. A modified click keeps its meaning (a new tab).
 */
export default function SectionLink({
  href,
  ...props
}: Omit<ComponentProps<typeof Link>, 'href' | 'onClick'> & { href: string }) {
  const pathname = usePathname();
  return (
    <Link
      {...props}
      href={href}
      onClick={(event) => {
        if (
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          !needsFullLoad(pathname, href)
        )
          return;
        event.preventDefault();
        window.location.assign(href);
      }}
    />
  );
}
