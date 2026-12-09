'use client';

import {
  useShoppingTabCounts,
  type ShoppingTabSeed,
} from '@/hooks/useShoppingTabCounts';
import { shoppingTabItems, type ShoppingTabKey } from '@/lib/shopping/tabs';
import { cn } from '@/lib/utils';
import Link from 'next/link';

/**
 * The shopping section's tabs: the list, recipes, prices and receipts. The
 * same row on all four pages, counts included: it reads them itself, from
 * what the page's server render passes as `seed` until its own fetch.
 */
export default function ShoppingTabs({
  current,
  seed,
}: {
  current: ShoppingTabKey;
  seed?: ShoppingTabSeed;
}) {
  const tabs = shoppingTabItems(useShoppingTabCounts(seed));
  return (
    <nav
      aria-label="Shopping"
      className="-mx-4 mb-4 overflow-x-auto px-4"
    >
      <ul className="flex gap-1.5">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
              className={cn(
                'focus-visible:outline-ring flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
                tab.key === current
                  ? 'bg-foreground text-background border-foreground'
                  : 'bg-card text-foreground'
              )}
            >
              {tab.label}
              {tab.count !== null && (
                <span
                  data-tab-count
                  className={cn(
                    'tabular-nums',
                    tab.key === current ? 'opacity-70' : 'text-muted-foreground'
                  )}
                >
                  {tab.count}
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
