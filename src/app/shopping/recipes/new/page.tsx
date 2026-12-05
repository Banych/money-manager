import RecipeForm from '@/components/recipes/recipe-form';
import { getAuthSession } from '@/lib/auth';
import { getProductCategories } from '@/lib/queries/shopping';
import Link from 'next/link';
import { redirect } from 'next/navigation';

export default async function NewRecipePage() {
  const session = await getAuthSession();
  if (!session?.user) redirect('/auth/signin');
  const categories = await getProductCategories(session.user.householdId);

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <Link
        href="/shopping/recipes"
        className="text-sm text-gray-500"
      >
        ← Recipes
      </Link>
      <h1 className="mt-2 mb-4 text-2xl font-bold text-gray-900">New recipe</h1>
      <RecipeForm categories={categories} />
    </div>
  );
}
