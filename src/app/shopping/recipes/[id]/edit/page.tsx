import type { Metadata } from 'next';
import RecipeForm from '@/components/recipes/recipe-form';
import { getAuthSession } from '@/lib/auth';
import { getRecipe } from '@/lib/queries/recipes';
import { getProductCategories } from '@/lib/queries/shopping';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'Edit recipe - Money Manager',
};

export default async function EditRecipePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const { id } = await params;
  const { householdId } = session.user;
  const [recipe, categories] = await Promise.all([
    getRecipe(householdId, id),
    getProductCategories(householdId),
  ]);
  if (!recipe) notFound();

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href={`/shopping/recipes/${recipe.id}`}
        className="text-sm text-muted-foreground"
      >
        ← {recipe.name}
      </Link>
      <PageHeading className="mt-2 mb-4">Edit {recipe.name}</PageHeading>
      <RecipeForm
        categories={categories}
        recipe={recipe}
      />
    </div>
  );
}
