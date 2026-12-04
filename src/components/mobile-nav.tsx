'use client';

import { cn } from '@/lib/utils';
import {
  ChartPie,
  CreditCard,
  LayoutDashboard,
  Plus,
  Receipt,
  ShoppingCart,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const tabs = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/accounts', label: 'Accounts', icon: CreditCard },
  { href: '/transactions', label: 'Transactions', icon: Receipt },
  { href: '/reports', label: 'Report', icon: ChartPie },
  { href: '/shopping', label: 'Shopping', icon: ShoppingCart },
] as const;

/**
 * The phone's navigation: a bar fixed to the bottom with the five sections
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

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname.startsWith(href);

  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar. */}
      <div
        aria-hidden
        className="h-20 md:hidden"
      />
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-sm md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-6 items-center">
          {tabs.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(href) ? 'page' : undefined}
              className={cn(
                'flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium',
                isActive(href) ? 'text-gray-900' : 'text-gray-500'
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="w-full truncate px-0.5 text-center">
                {label}
              </span>
            </Link>
          ))}
          <Link
            href="/transactions/new"
            aria-label="Add transaction"
            className="flex min-h-14 items-center justify-center"
          >
            <span className="bg-primary text-primary-foreground flex h-12 w-12 items-center justify-center rounded-full shadow-md">
              <Plus className="h-6 w-6" />
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}
