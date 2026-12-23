'use client';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { useDeleteAccount } from '@/hooks/useAccounts';
import {
  AccountEntriesChangedError,
  canConfirmDelete,
  deleteAccountWarning,
  needsTypedName,
} from '@/lib/account-delete';
import { QUIET_DELETE_BUTTON } from '@/lib/quiet-delete';
import { cn } from '@/lib/utils';
import { ClassValue } from 'clsx';
import { Trash2 } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';

interface DeleteAccountButtonProps {
  accountId: string;
  accountName: string;
  /** The account's entries, deleted with it; read when the page rendered. */
  entryCount: number;
  className?: ClassValue;
  variant?: 'button' | 'menu';
  redirectOnDeleteTo?: string; // default /accounts
}

export function DeleteAccountButton({
  accountId,
  accountName,
  entryCount,
  className,
  variant = 'button',
  redirectOnDeleteTo = '/accounts',
}: DeleteAccountButtonProps) {
  const [open, setOpen] = useState(false);
  // What the open dialog says will go, taken when it opens: a refresh of the
  // page behind it must not change the sentence under a typed name.
  const [shownCount, setShownCount] = useState(entryCount);
  const [confirmText, setConfirmText] = useState('');
  const [serverError, setServerError] = useState<string | null>(null);
  const { mutate: deleteAccount, isPending } = useDeleteAccount();
  const router = useRouter();
  const pathname = usePathname();

  const requiresNameConfirm = needsTypedName(shownCount);
  const canConfirm = canConfirmDelete(shownCount, confirmText, accountName);

  const handleConfirm = () => {
    setServerError(null);
    deleteAccount(
      { id: accountId, entryCount: shownCount },
      {
        onSuccess: () => {
          setOpen(false);
          setConfirmText('');
          if (pathname?.includes(accountId)) {
            router.push(redirectOnDeleteTo);
          }
        },
        onError: (err: unknown) => {
          if (err instanceof AccountEntriesChangedError) {
            // Entries came or went since the dialog opened: show the new
            // number, ask again, and render the page behind again (the
            // hook reloads its entry list).
            setShownCount(err.entryCount);
            setConfirmText('');
            router.refresh();
          }
          // accountDeleteFailure() wrote the message.
          setServerError(
            err instanceof Error ? err.message : 'Failed to delete account'
          );
        },
      }
    );
  };

  const trigger = (
    <Button
      variant="ghost"
      size="sm"
      className={cn(
        variant === 'button' ? QUIET_DELETE_BUTTON : 'justify-start',
        className
      )}
      disabled={isPending}
    >
      <Trash2 className="mr-2 h-4 w-4" />
      {isPending ? 'Deleting...' : 'Delete account'}
    </Button>
  );

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        // Escape while the delete runs: a refusal shows only in the dialog.
        if (isPending) return;
        setOpen(next);
        if (next) setShownCount(entryCount);
        // A cancelled dialog opens empty next time: the typed name is the
        // confirmation, so it must not carry over.
        if (!next) {
          setConfirmText('');
          setServerError(null);
        }
      }}
    >
      <AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete account</AlertDialogTitle>
          <AlertDialogDescription>
            {deleteAccountWarning(accountName, shownCount)}
          </AlertDialogDescription>
          {requiresNameConfirm && (
            <div className="mt-4 space-y-2 text-sm">
              <p>
                Type the account name{' '}
                <code className="rounded bg-muted px-1">{accountName}</code> to
                confirm.
              </p>
              <input
                autoFocus
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={accountName}
                aria-label="Account name"
                className="min-h-11 w-full rounded border border-input bg-background px-2 py-1 text-sm"
              />
            </div>
          )}
          {serverError && (
            <p className="mt-2 text-sm text-destructive">{serverError}</p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Keep</AlertDialogCancel>
          <AlertDialogAction
            onClick={(event) => {
              // Stay open: a refusal (the balance, the entry count) shows here.
              event.preventDefault();
              handleConfirm();
            }}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            disabled={isPending || !canConfirm}
          >
            {isPending ? 'Deleting...' : canConfirm ? 'Confirm' : 'Type name'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export default DeleteAccountButton;
