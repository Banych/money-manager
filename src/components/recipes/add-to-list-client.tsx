'use client';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { QuantityUnit } from '@/generated/prisma';
import { useAddRecipeToList } from '@/hooks/useRecipes';
import type { RecipeJson } from '@/lib/queries/recipes';
import {
  addedMessage,
  addToListBody,
  addToListDraft,
  editRow,
  setServings,
  showsUnit,
  toggleRow,
} from '@/lib/recipes/add-to-list-form';
import { undoMessage, undoRecipeAdd } from '@/lib/recipes/client';
import { shoppingKeys } from '@/lib/shopping/client';
import { parseQuantityInput, UNIT_OPTIONS } from '@/lib/shopping/list-view';
import { cn } from '@/lib/utils';
import { useQueryClient } from '@tanstack/react-query';
import { ShoppingCart } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

/**
 * The add-to-list screen (recipes spec, flow 2): every ingredient ticked,
 * servings scaling the amounts, any amount editable. Nothing here edits the
 * recipe.
 */
export default function AddToListClient({ recipe }: { recipe: RecipeJson }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  // Made once: the same clientIds go with every tap, so a repeat adds nothing.
  const [draft, setDraft] = useState(() =>
    addToListDraft(recipe, () => crypto.randomUUID())
  );
  const addToList = useAddRecipeToList(recipe.id);
  const ticked = draft.rows.filter((row) => row.ticked).length;

  const submit = () => {
    const result = addToListBody(draft);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    addToList.mutate(result.body, {
      onSuccess: (items) => {
        toast.success(addedMessage(items.length, recipe.name), {
          duration: 10_000,
          action: {
            label: 'Undo',
            onClick: () =>
              void undoRecipeAdd(items)
                .then((undone) => toast(undoMessage(undone)))
                .finally(
                  () =>
                    void queryClient.invalidateQueries({
                      queryKey: shoppingKeys.list(),
                    })
                ),
          },
        });
        router.push('/shopping');
      },
      onError: (error) => toast.error(error.message),
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <label
          htmlFor="servings"
          className="text-foreground text-sm font-medium"
        >
          Servings
        </label>
        <Input
          id="servings"
          inputMode="numeric"
          value={draft.servingsText}
          onChange={(event) =>
            setDraft((current) => setServings(current, event.target.value))
          }
          className="h-11 w-20"
        />
        <span className="text-muted-foreground text-sm">
          recipe: {recipe.servings}
        </span>
      </div>

      <ul className="bg-card divide-y rounded-lg border">
        {draft.rows.map((row, index) => {
          const invalid = Number.isNaN(parseQuantityInput(row.quantityText));
          return (
            <li
              key={row.clientId}
              className={cn(
                'flex flex-col gap-1 px-3 py-2',
                !row.ticked && 'opacity-60'
              )}
            >
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={row.ticked}
                  onChange={() =>
                    setDraft((current) => toggleRow(current, index))
                  }
                  className="accent-primary h-5 w-5 shrink-0"
                />
                <span className="text-foreground min-w-0 font-medium break-words">
                  {row.kindName}
                </span>
              </label>
              <div className="flex gap-2 pl-8">
                <Input
                  inputMode="decimal"
                  value={row.quantityText}
                  placeholder="—"
                  aria-label={`Amount of ${row.kindName}`}
                  aria-invalid={invalid}
                  onChange={(event) =>
                    setDraft((current) =>
                      editRow(current, index, {
                        quantityText: event.target.value,
                      })
                    )
                  }
                  className="h-11 w-24"
                />
                {showsUnit(row) && (
                  <Select
                    value={row.unit}
                    onValueChange={(value) =>
                      setDraft((current) =>
                        editRow(current, index, { unit: value as QuantityUnit })
                      )
                    }
                  >
                    <SelectTrigger
                      className="w-24 data-[size=default]:h-11"
                      aria-label={`Unit of ${row.kindName}`}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {UNIT_OPTIONS.map((option) => (
                        <SelectItem
                          key={option.value}
                          value={option.value}
                        >
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <Button
        type="button"
        className="h-11 w-full"
        disabled={ticked === 0 || addToList.isPending}
        onClick={submit}
      >
        <ShoppingCart className="h-4 w-4" />
        Add {ticked} {ticked === 1 ? 'item' : 'items'}
      </Button>
    </div>
  );
}
