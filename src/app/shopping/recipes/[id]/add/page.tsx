import type { Metadata } from 'next';
import AddToListClient from '@/components/recipes/add-to-list-client';
import { getAuthSession } from '@/lib/auth';
import { getRecipe } from '@/lib/queries/recipes';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Add to list - Money Manager',
};

/** Puts a recipe's ingredients on the shopping list (recipes spec, flow 2). */
export default async function AddRecipeToListPage({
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
        href={`/shopping/recipes/${recipe.id}`}
        className="text-sm text-muted-foreground"
      >
        ← {recipe.name}
      </Link>
      <PageHeading className="mt-2 mb-4">
        Add “{recipe.name}” to the list
      </PageHeading>
      <AddToListClient recipe={recipe} />
    </div>
  );
}
