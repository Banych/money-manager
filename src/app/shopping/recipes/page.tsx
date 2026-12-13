import type { Metadata } from 'next';
import RecipeListClient from '@/components/recipes/recipe-list-client';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import { Button } from '@/components/ui/button';
import { getAuthSession } from '@/lib/auth';
import { getRecipes } from '@/lib/queries/recipes';
import { getShoppingList } from '@/lib/queries/shopping';
import { getPendingTrips } from '@/lib/queries/shopping-trips';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Recipes - Money Manager',
};

/** The household's recipes, by name, with a name filter (recipes spec, flow 1). */
export default async function RecipesPage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { householdId } = session.user;
  const [recipes, items, trips] = await Promise.all([
    getRecipes(householdId),
    getShoppingList(householdId),
    getPendingTrips(householdId),
  ]);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <div className="mb-3 flex items-center justify-between gap-3">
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
      <ShoppingTabs
        current="recipes"
        seed={{
          items,
          trips,
          user: { id: session.user.id, name: session.user.name ?? null },
        }}
      />
      <RecipeListClient recipes={recipes} />
    </div>
  );
}
