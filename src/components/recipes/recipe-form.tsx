'use client';

import IngredientRow from '@/components/recipes/ingredient-row';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useSaveRecipe } from '@/hooks/useRecipes';
import type { RecipeJson } from '@/lib/queries/recipes';
import type { ProductCategoryJson } from '@/lib/queries/shopping';
import {
  emptyIngredient,
  emptyRecipeDraft,
  moveIngredient,
  recipeDraft,
  recipeFormBody,
  type IngredientDraft,
  type RecipeDraft,
} from '@/lib/recipes/recipe-form';
import { Loader2, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from 'sonner';

const newKey = () => crypto.randomUUID();

/**
 * The recipe form, for a new recipe or an edit (recipes spec, flow 1): a
 * name, servings, ingredient rows and an optional method. What was typed
 * stays when the server refuses it.
 */
export default function RecipeForm({
  categories,
  recipe,
}: {
  categories: ProductCategoryJson[];
  recipe?: RecipeJson;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<RecipeDraft>(() =>
    recipe ? recipeDraft(recipe, newKey) : emptyRecipeDraft(newKey)
  );
  // The row "Add ingredient" just made, so its kind field takes the focus.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const { mutate: save, isPending } = useSaveRecipe(recipe?.id);
  // Saved and on its way to the recipe page: a second tap would save again
  // and be refused as a duplicate name.
  const [saved, setSaved] = useState(false);
  const busy = isPending || saved;

  const setRows = (update: (rows: IngredientDraft[]) => IngredientDraft[]) =>
    setDraft((current) => ({
      ...current,
      ingredients: update(current.ingredients),
    }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const result = recipeFormBody(draft);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    save(result.body, {
      onSuccess: (result) => {
        setSaved(true);
        toast.success('Recipe saved.');
        router.push(`/shopping/recipes/${result.id}`);
        router.refresh();
      },
      onError: (error) => toast.error(error.message),
    });
  };

  return (
    <form
      onSubmit={submit}
      className="space-y-4"
      aria-label={recipe ? 'Edit recipe' : 'New recipe'}
    >
      <div className="space-y-1">
        <label
          htmlFor="recipe-name"
          className="text-sm font-medium text-foreground"
        >
          Name
        </label>
        <Input
          id="recipe-name"
          value={draft.name}
          onChange={(event) =>
            setDraft((current) => ({ ...current, name: event.target.value }))
          }
          placeholder="e.g. Chicken curry"
          autoComplete="off"
          maxLength={80}
          className="h-11"
        />
      </div>

      <div className="space-y-1">
        <label
          htmlFor="recipe-servings"
          className="text-sm font-medium text-foreground"
        >
          Servings
        </label>
        <Input
          id="recipe-servings"
          value={draft.servingsText}
          onChange={(event) =>
            setDraft((current) => ({
              ...current,
              servingsText: event.target.value,
            }))
          }
          inputMode="numeric"
          className="h-11 w-24"
        />
      </div>

      <section aria-labelledby="recipe-ingredients">
        <h2
          id="recipe-ingredients"
          className="mb-2 text-sm font-medium text-foreground"
        >
          Ingredients
        </h2>
        <ol className="space-y-2">
          {draft.ingredients.map((row, index) => (
            <IngredientRow
              key={row.key}
              row={row}
              index={index}
              count={draft.ingredients.length}
              categories={categories}
              autoFocus={row.key === focusKey}
              onChange={(next) =>
                setRows((rows) =>
                  rows.map((item) => (item.key === row.key ? next : item))
                )
              }
              onMove={(delta) =>
                setRows((rows) =>
                  moveIngredient(
                    rows,
                    rows.findIndex((item) => item.key === row.key),
                    delta
                  )
                )
              }
              onRemove={() =>
                setRows((rows) => rows.filter((item) => item.key !== row.key))
              }
            />
          ))}
        </ol>
        <Button
          type="button"
          variant="outline"
          className="mt-2 h-11"
          onClick={() => {
            const row = emptyIngredient(newKey());
            setFocusKey(row.key);
            setRows((rows) => [...rows, row]);
          }}
        >
          <Plus className="h-4 w-4" />
          Add ingredient
        </Button>
      </section>

      <div className="space-y-1">
        <label
          htmlFor="recipe-method"
          className="text-sm font-medium text-foreground"
        >
          Method (optional)
        </label>
        <Textarea
          id="recipe-method"
          value={draft.method}
          onChange={(event) =>
            setDraft((current) => ({ ...current, method: event.target.value }))
          }
          rows={6}
          maxLength={5000}
        />
      </div>

      <Button
        type="submit"
        className="h-11 w-full"
        disabled={busy}
      >
        {busy && <Loader2 className="h-5 w-5 animate-spin" />}
        Save
      </Button>
    </form>
  );
}
