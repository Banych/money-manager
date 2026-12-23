import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import UserAvatar from '@/components/user-avatar';
import { User } from '@/generated/prisma';
import { accountMenuLabel } from '@/lib/nav';
import { queueStore } from '@/lib/shopping/queue-store';
import { entryQueueStore } from '@/lib/transactions/entry-queue-store';
import { signOutAndClear } from '@/lib/sign-out';
import { createEntryKey } from '@/hooks/useTransactions';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { signOut } from 'next-auth/react';
import { FC } from 'react';

/** 44 px on phones, like the app's other controls (issue 221). */
const MENU_ITEM = 'min-h-11 cursor-pointer sm:min-h-0';

type Props = {
  user: Pick<User, 'image' | 'name' | 'email'>;
};

/** The rules (confirm, clear only after a sign-out that went through) are `signOutAndClear()`. */
function signOutHere(callbackUrl: string, queryClient: QueryClient) {
  return signOutAndClear({
    // An entry still being sent is in no queue yet, and with no answer it
    // would be dropped too.
    waiting: () =>
      queueStore.waiting() +
      entryQueueStore.waiting() +
      queryClient.isMutating({ mutationKey: createEntryKey }),
    confirm: (message) => window.confirm(message),
    signOut: () => signOut({ callbackUrl, redirect: false }),
    clear: () => {
      queueStore.clearAll();
      entryQueueStore.clearAll();
    },
    navigate: (url) => {
      window.location.href = url;
    },
    failed: () => {
      toast.error('Could not sign out. Check the connection and try again.');
    },
  });
}

const ProfileDropdown: FC<Props> = ({ user }) => {
  const queryClient = useQueryClient();
  return (
    <DropdownMenu>
      {/* 44 px to tap, the 32 px avatar inside; the negative margin keeps
          the top bar its height. */}
      <DropdownMenuTrigger
        aria-label={accountMenuLabel(user)}
        className="-my-1.5 flex size-11 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <UserAvatar
          user={{
            image: user.image,
            name: user.name,
            email: user.email,
          }}
        />
      </DropdownMenuTrigger>

      {/* Wide enough for "Download transactions (CSV)" on one line; never
          wider than the phone (issue 221). */}
      <DropdownMenuContent className="w-64 max-w-[calc(100vw-1rem)]">
        <DropdownMenuLabel className="flex flex-col items-start gap-1">
          {user.name && (
            <span className="text-lg font-medium">{user.name}</span>
          )}
          {user.email && (
            <span className="truncate text-sm font-normal text-foreground">
              {user.email}
            </span>
          )}
        </DropdownMenuLabel>

        <DropdownMenuSeparator />

        {/* Plain links: the export routes answer with a CSV attachment. */}
        <DropdownMenuItem asChild>
          <a
            href="/api/export/accounts"
            download
            className={MENU_ITEM}
          >
            Download accounts (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href="/api/export/transactions"
            download
            className={MENU_ITEM}
          >
            Download transactions (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href="/api/export/purchases"
            download
            className={MENU_ITEM}
          >
            Download purchases (CSV)
          </a>
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onSelect={(event) => {
            event.preventDefault();
            const callbackUrl =
              typeof window !== 'undefined'
                ? `${window.location.origin}/auth/signin`
                : '/auth/signin';
            void signOutHere(callbackUrl, queryClient);
          }}
          className={`${MENU_ITEM} text-destructive hover:text-destructive focus:text-destructive`}
        >
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ProfileDropdown;
