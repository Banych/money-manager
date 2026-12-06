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
        className="text-muted-foreground text-sm"
      >
        ← Recipes
      </Link>
      <h1 className="text-foreground mt-2 mb-4 text-2xl font-bold">
        New recipe
      </h1>
      <RecipeForm categories={categories} />
    </div>
  );
}
