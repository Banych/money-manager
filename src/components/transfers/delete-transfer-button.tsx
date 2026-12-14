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
import { useDeleteTransfer } from '@/hooks/useTransfers';
import { browserCanGoBack } from '@/lib/nav';
import { QUIET_DELETE_BUTTON } from '@/lib/quiet-delete';
import { Trash } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Deletes both sides of a transfer after one confirm. */
export default function DeleteTransferButton({
  transferId,
}: {
  transferId: string;
}) {
  const { mutate, isPending } = useDeleteTransfer();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  return (
    <AlertDialog onOpenChange={() => setError(null)}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          className={QUIET_DELETE_BUTTON}
          disabled={isPending}
        >
          <Trash className="size-4" />
          Delete transfer
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete transfer</AlertDialogTitle>
          <AlertDialogDescription>
            Both sides go, and both balances change back. This cannot be undone.
          </AlertDialogDescription>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Keep</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            onClick={(event) => {
              // Stay open: a refusal shows here.
              event.preventDefault();
              mutate(transferId, {
                onSuccess: () => {
                  if (browserCanGoBack()) router.back();
                  else router.push('/transactions');
                },
                onError: (err) => setError(err.message),
              });
            }}
          >
            <Trash className="size-4" />
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
