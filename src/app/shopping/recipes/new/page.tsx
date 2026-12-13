import type { Metadata } from 'next';
import RecipeForm from '@/components/recipes/recipe-form';
import { getAuthSession } from '@/lib/auth';
import { getProductCategories } from '@/lib/queries/shopping';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import PageHeading from '@/components/ui/page-heading';

export const metadata: Metadata = {
  title: 'New recipe - Money Manager',
};

export default async function NewRecipePage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const categories = await getProductCategories(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping/recipes"
        className="text-sm text-muted-foreground"
      >
        ← Recipes
      </Link>
      <PageHeading className="mt-2 mb-4">New recipe</PageHeading>
      <RecipeForm categories={categories} />
    </div>
  );
}
