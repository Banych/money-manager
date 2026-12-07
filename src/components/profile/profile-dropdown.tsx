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
import { clearQueues } from '@/lib/shopping/offline-queue';
import { signOut } from 'next-auth/react';
import { FC } from 'react';

type Props = {
  user: Pick<User, 'image' | 'name' | 'email'>;
};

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
            // A shared browser keeps no shopping queue for the next person.
            clearQueues(window.localStorage);
            signOut({ callbackUrl });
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
