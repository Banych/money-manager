import ShoppingPageClient from '@/components/shopping/shopping-page-client';
import { getAuthSession } from '@/lib/auth';
import { getProductCategories, getShoppingList } from '@/lib/queries/shopping';
import { redirect } from 'next/navigation';

export default async function ShoppingPage() {
  const session = await getAuthSession();
  if (!session?.user) {
    redirect('/auth/signin');
  }

  const [items, categories] = await Promise.all([
    getShoppingList(session.user.householdId),
    getProductCategories(session.user.householdId),
  ]);

  return (
    <ShoppingPageClient
      userId={session.user.id}
      initialItems={items}
      initialCategories={categories}
    />
  );
}
