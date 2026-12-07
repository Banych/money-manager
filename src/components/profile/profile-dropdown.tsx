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
import { toast } from 'sonner';
import { signOut } from 'next-auth/react';
import { FC } from 'react';

type Props = {
  user: Pick<User, 'image' | 'name' | 'email'>;
};

/**
 * Signs out, then clears the offline shopping queue, so a shared browser
 * keeps no item names or amounts for the next person. Waiting changes are
 * dropped only after a confirm, and only once the sign-out went through:
 * offline it fails, and the queue stays to be sent.
 */
async function signOutAndClear(callbackUrl: string) {
  const waiting = waitingChanges(window.localStorage);
  if (
    waiting > 0 &&
    !window.confirm(
      `${waiting} shopping ${waiting === 1 ? 'change has' : 'changes have'} not been sent yet. Sign out and drop ${waiting === 1 ? 'it' : 'them'}?`
    )
  ) {
    return;
  }
  try {
    const { url } = await signOut({ callbackUrl, redirect: false });
    clearQueues(window.localStorage);
    window.location.href = url;
  } catch {
    toast.error('Could not sign out. Check the connection and try again.');
  }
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
            void signOutAndClear(callbackUrl);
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
