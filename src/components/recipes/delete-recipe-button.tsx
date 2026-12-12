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
import { useDeleteRecipe } from '@/hooks/useRecipes';
import { confirmOnce } from '@/lib/confirm-once';
import { Trash } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

/** Deletes a recipe after a confirm; its items on the list stay. */
export default function DeleteRecipeButton({
  id,
  name,
}: {
  id: string;
  name: string;
}) {
  const router = useRouter();
  const { mutate: deleteRecipe, isPending } = useDeleteRecipe();
  const [deleteConfirm] = useState(confirmOnce);

  return (
    <AlertDialog onOpenChange={(open) => open && deleteConfirm.reset()}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={isPending}
        >
          <Trash className="h-4 w-4" />
          Delete
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Items already on the shopping list stay there.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11">Cancel</AlertDialogCancel>
          <AlertDialogAction
            className="h-11"
            onClick={() =>
              deleteConfirm.run(() =>
                deleteRecipe(id, {
                  onSuccess: () => {
                    toast(`Deleted ${name}`);
                    router.push('/shopping/recipes');
                    router.refresh();
                  },
                  onError: (error) => toast.error(error.message),
                })
              )
            }
          >
            Delete
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
