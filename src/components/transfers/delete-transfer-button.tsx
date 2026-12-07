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
          variant="destructive"
          className="min-h-11 w-full"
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
          {error && <p className="text-destructive text-sm">{error}</p>}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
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
