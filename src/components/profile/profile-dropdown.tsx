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
import { clearQueues, waitingChanges } from '@/lib/shopping/offline-queue';
import {
  clearEntryQueues,
  waitingEntries,
} from '@/lib/transactions/entry-queue';
import { signOutAndClear } from '@/lib/sign-out';
import { toast } from 'sonner';
import { signOut } from 'next-auth/react';
import { FC } from 'react';

type Props = {
  user: Pick<User, 'image' | 'name' | 'email'>;
};

/** The rules (confirm, clear only after a sign-out that went through) are `signOutAndClear()`. */
function signOutHere(callbackUrl: string) {
  return signOutAndClear({
    waiting: () =>
      waitingChanges(window.localStorage) + waitingEntries(window.localStorage),
    confirm: (message) => window.confirm(message),
    signOut: () => signOut({ callbackUrl, redirect: false }),
    clear: () => {
      clearQueues(window.localStorage);
      clearEntryQueues(window.localStorage);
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
  return (
    <DropdownMenu>
      <DropdownMenuTrigger>
        <UserAvatar
          user={{
            image: user.image,
            name: user.name,
            email: user.email,
          }}
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent className="max-w-52">
        <DropdownMenuLabel className="flex flex-col items-start gap-1">
          {user.name && (
            <span className="text-lg font-medium">{user.name}</span>
          )}
          {user.email && (
            <span className="text-foreground truncate text-sm font-normal">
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
            className="cursor-pointer"
          >
            Download accounts (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href="/api/export/transactions"
            download
            className="cursor-pointer"
          >
            Download transactions (CSV)
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a
            href="/api/export/purchases"
            download
            className="cursor-pointer"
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
            void signOutHere(callbackUrl);
          }}
          className="text-destructive hover:text-destructive focus:text-destructive cursor-pointer"
        >
          Sign Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default ProfileDropdown;
