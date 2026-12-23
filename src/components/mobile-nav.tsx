'use client';

import SectionLink from '@/components/section-link';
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
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-center">
          {MOBILE_TABS.map(({ href, label }) => {
            const Icon = ICONS[href];
            return (
              <SectionLink
                key={href}
                href={href}
                aria-current={isActive(href) ? 'page' : undefined}
                className={cn(
                  'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs',
                  FOCUS,
                  isActive(href)
                    ? 'font-semibold text-link'
                    : 'font-medium text-muted-foreground'
                )}
              >
                {/* The current tab's pill: its colour alone was too close to
                    the others' (1.56:1 light, 1.02:1 dark). */}
                <span
                  className={cn(
                    'flex h-7 w-12 items-center justify-center rounded-full',
                    isActive(href) && 'bg-primary/12 dark:bg-link/20'
                  )}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className="w-full truncate px-0.5 text-center">
                  {label}
                </span>
              </SectionLink>
            );
          })}
          <Link
            href="/transactions/new"
            aria-label="Add transaction"
            className={cn('flex min-h-14 items-center justify-center', FOCUS)}
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-md">
              <Plus className="h-6 w-6" />
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}
