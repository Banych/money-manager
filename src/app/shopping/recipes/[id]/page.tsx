import type { Metadata } from 'next';
import DeleteRecipeButton from '@/components/recipes/delete-recipe-button';
import { Button } from '@/components/ui/button';
import { getAuthSession } from '@/lib/auth';
import { getRecipe } from '@/lib/queries/recipes';
import { formatQuantity } from '@/lib/shopping/list-view';
import { Pencil, ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Recipe - Money Manager',
};

/** One recipe: servings, ingredients in order and the method. */
export default async function RecipePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { id } = await params;
  const recipe = await getRecipe(session.user.householdId, id);
  if (!recipe) notFound();

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping/recipes"
        className="text-sm text-muted-foreground"
      >
        ← Recipes
      </Link>
      <PageHeading className="mt-2">{recipe.name}</PageHeading>
      <p className="mb-4 text-sm text-muted-foreground">
        Serves {recipe.servings}
      </p>

      <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
        Ingredients
      </h2>
      <ul className="mb-6 divide-y rounded-lg border bg-card">
        {recipe.ingredients.map((item) => {
          const amount = formatQuantity(item.quantity, item.unit);
          return (
            <li
              key={item.id}
              className="flex min-h-12 flex-col justify-center px-3 py-2"
            >
              <span className="flex justify-between gap-3">
                <span className="font-medium text-foreground">
                  {item.kindName}
                </span>
                {amount && <span className="text-foreground">{amount}</span>}
              </span>
              {item.note && (
                <span className="text-sm text-muted-foreground">
                  {item.note}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {recipe.method && (
        <>
          <h2 className="mb-2 text-sm font-semibold tracking-wide text-muted-foreground uppercase">
            Method
          </h2>
          <p className="mb-6 whitespace-pre-wrap text-foreground">
            {recipe.method}
          </p>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        <Button
          asChild
          className="h-11"
        >
          <Link href={`/shopping/recipes/${recipe.id}/add`}>
            <ShoppingCart className="h-4 w-4" />
            Add to list
          </Link>
        </Button>
        <Button
          asChild
          variant="outline"
          className="h-11"
        >
          <Link href={`/shopping/recipes/${recipe.id}/edit`}>
            <Pencil className="h-4 w-4" />
            Edit
          </Link>
        </Button>
        <DeleteRecipeButton
          id={recipe.id}
          name={recipe.name}
        />
      </div>
    </div>
  );
}
