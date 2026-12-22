'use client';

import {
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
import { useDeleteTransaction } from '@/hooks/useTransactions';
import { confirmOnce } from '@/lib/confirm-once';
import { browserCanGoBack } from '@/lib/nav';
import { QUIET_DELETE_BUTTON } from '@/lib/quiet-delete';
import { deleteEntryQuestion } from '@/lib/transaction-view';
import { cn } from '@/lib/utils';
import { AlertDialog } from '@radix-ui/react-alert-dialog';
import { Trash } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { FC, useState } from 'react';

type DeleteTransactionButtonProps = {
  transactionId: string;
  /** What the dialog names: the amount, its kind and the account it leaves. */
  amount: number;
  currency: string;
  type: 'INCOME' | 'EXPENSE';
  accountName: string;
  className?: string;
};

const DeleteTransactionButton: FC<DeleteTransactionButtonProps> = ({
  transactionId,
  amount,
  currency,
  type,
  accountName,
  className,
}) => {
  const [deleteConfirm] = useState(confirmOnce);
  const question = deleteEntryQuestion({ amount, currency, type, accountName });
  const { mutate: deleteTransaction, isPending: isDeleting } =
    useDeleteTransaction();
  const router = useRouter();

  const handleDelete = () => {
    deleteTransaction(transactionId, {
      onSuccess: () => {
        // Opened from a link, there is no page to go back to.
        if (browserCanGoBack()) router.back();
        else router.push('/transactions');
      },
    });
  };

  return (
    <AlertDialog onOpenChange={(open) => open && deleteConfirm.reset()}>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          className={cn(QUIET_DELETE_BUTTON, className)}
          disabled={isDeleting}
        >
          <Trash className="size-4" />
          Delete entry
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{question.title}</AlertDialogTitle>
          <AlertDialogDescription>{question.detail}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>Keep</AlertDialogCancel>
          <AlertDialogAction
            onClick={() => deleteConfirm.run(handleDelete)}
            disabled={isDeleting}
            className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
          >
            <Trash className="size-4" />
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export default DeleteTransactionButton;
