import RecipeListClient from '@/components/recipes/recipe-list-client';
import { Button } from '@/components/ui/button';
import { getAuthSession } from '@/lib/auth';
import { getRecipes } from '@/lib/queries/recipes';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

/** The household's recipes, by name, with a name filter (recipes spec, flow 1). */
export default async function RecipesPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const recipes = await getRecipes(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping"
        className="text-muted-foreground text-sm"
      >
        ← Shopping list
      </Link>
      <div className="mt-2 mb-4 flex items-center justify-between gap-3">
        <PageHeading>Recipes</PageHeading>
        <Button
          asChild
          className="h-11"
        >
          <Link href="/shopping/recipes/new">
            <Plus className="h-5 w-5" />
            New recipe
          </Link>
        </Button>
      </div>
      <RecipeListClient recipes={recipes} />
    </div>
  );
}
