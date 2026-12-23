'use client';

import ProfileDropdown from '@/components/profile/profile-dropdown';
import SectionLink from '@/components/section-link';
import { Button } from '@/components/ui/button';
import { DESKTOP_LINKS, isActivePath, topBarAccount } from '@/lib/nav';
import { cn } from '@/lib/utils';
import {
  ChartPie,
  CreditCard,
  LayoutDashboard,
  Receipt,
  ShoppingCart,
  User,
  type LucideIcon,
} from 'lucide-react';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ICONS: Record<string, LucideIcon> = {
  '/dashboard': LayoutDashboard,
  '/accounts': CreditCard,
  '/transactions': Receipt,
  '/shopping': ShoppingCart,
  '/reports': ChartPie,
};

export default function Navigation() {
  const pathname = usePathname();
  const { data: session, status } = useSession();
  const account = topBarAccount(status, Boolean(session?.user));

  // Don't show navigation on sign-in page
  if (pathname === '/auth/signin') {
    return null;
  }

  return (
    <div
      data-top-bar
      className="sticky top-0 z-50 border-b bg-card/80 backdrop-blur-sm"
    >
      <div className="container mx-auto max-w-4xl px-4 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <SectionLink
              href={session?.user ? '/dashboard' : '/'}
              className="text-xl font-bold text-foreground"
            >
              Money Manager
            </SectionLink>

            {/* Main Navigation Links */}
            {session?.user && (
              <nav className="hidden items-center space-x-4 md:flex">
                {DESKTOP_LINKS.map(({ href, label }) => {
                  const Icon = ICONS[href];
                  return (
                    <SectionLink
                      key={href}
                      href={href}
                      aria-current={
                        isActivePath(pathname, href) ? 'page' : undefined
                      }
                      className={cn(
                        'rounded-md px-3 py-2 text-sm font-medium transition-colors',
                        isActivePath(pathname, href)
                          ? 'bg-accent text-foreground'
                          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                      )}
                    >
                      <Icon className="mr-1 inline h-4 w-4" />
                      {label}
                    </SectionLink>
                  );
                })}
              </nav>
            )}
          </div>

          <div className="flex items-center space-x-4">
            {account === 'placeholder' ? (
              // The profile button's box, so nothing moves when the session lands.
              <div
                aria-hidden
                data-account-placeholder
                className="-my-1.5 flex size-11 items-center justify-center"
              >
                <div className="size-8 rounded-full bg-muted" />
              </div>
            ) : account === 'profile' && session?.user ? (
              <ProfileDropdown
                user={{
                  image: session.user.image || '',
                  name: session.user.name || '',
                  email: session.user.email || '',
                }}
              />
            ) : (
              <Button asChild>
                <Link href="/auth/signin?callbackUrl=%2F">
                  <User className="mr-2 h-4 w-4" />
                  Sign In
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
