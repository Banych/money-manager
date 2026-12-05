'use client';

import { isActivePath, MOBILE_TABS } from '@/lib/nav';
import { cn } from '@/lib/utils';
import {
  ChartPie,
  LayoutDashboard,
  Plus,
  Receipt,
  ShoppingCart,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/transactions': Receipt,
  '/shopping': ShoppingCart,
  '/reports': ChartPie,
};

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/**
 * The phone's navigation: a bar fixed to the bottom with four sections (Accounts is reached from Home)
 * and a "+" that opens the add-transaction form from any page. Below `md`
 * only; the top bar's links take over from there. Shown only when signed in
 * (`session?.user`, as everywhere on the client).
 */
export default function MobileNav() {
  const pathname = usePathname();
  const { data: session } = useSession();

  if (pathname === '/auth/signin' || !session?.user) {
    return null;
  }

  const isActive = (href: string) => isActivePath(pathname, href);

  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar. */}
      <div
        aria-hidden
        className="h-20 md:hidden"
      />
      <nav
        aria-label="Main"
        className="bg-card/95 fixed inset-x-0 bottom-0 z-40 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          {MOBILE_TABS.map(({ href, label }) => {
            const Icon = ICONS[href];
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium',
                  FOCUS,
                  isActive(href) ? 'text-primary' : 'text-muted-foreground'
                )}
              >
                <Icon className="h-5 w-5" />
                <span className="w-full truncate px-0.5 text-center">
                  {label}
                </span>
              </Link>
            );
          })}
          <Link
            href="/transactions/new"
            aria-label="Add transaction"
            className={cn('flex min-h-14 items-center justify-center', FOCUS)}
          >
            <span className="bg-primary text-primary-foreground flex h-12 w-12 items-center justify-center rounded-2xl shadow-md">
              <Plus className="h-6 w-6" />
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}
