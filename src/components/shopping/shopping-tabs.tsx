import { cn } from '@/lib/utils';
import Link from 'next/link';

type Tab = 'list' | 'recipes' | 'prices' | 'receipts';

interface ShoppingTabsProps {
  current: Tab;
  /** Lines on the list; left out where the page does not know it. */
  listCount?: number;
  /** Trips still waiting for prices. */
  receiptCount?: number;
}

/** The shopping section's tabs: the list, recipes, prices and receipts. */
export default function ShoppingTabs({
  current,
  listCount,
  receiptCount,
}: ShoppingTabsProps) {
  const tabs: { key: Tab; href: string; label: string }[] = [
    {
      key: 'list',
      href: '/shopping',
      label: listCount ? `List · ${listCount}` : 'List',
    },
    { key: 'recipes', href: '/shopping/recipes', label: 'Recipes' },
    { key: 'prices', href: '/shopping/prices', label: 'Prices' },
    {
      key: 'receipts',
      href: '/shopping/trips',
      label: receiptCount ? `Receipts (${receiptCount})` : 'Receipts',
    },
  ];
  return (
    <nav
      aria-label="Shopping"
      className="-mx-4 mb-4 overflow-x-auto px-4"
    >
      <ul className="flex gap-2">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <Link
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
              className={cn(
                'focus-visible:outline-ring flex min-h-11 items-center rounded-full border px-4 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2',
                tab.key === current
                  ? 'bg-foreground text-background border-foreground'
                  : 'bg-card text-foreground'
              )}
            >
              {tab.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
