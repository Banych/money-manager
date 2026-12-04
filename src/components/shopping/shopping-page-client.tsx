'use client';

import AddListItemForm from '@/components/shopping/add-list-item-form';
import ShoppingListRow from '@/components/shopping/shopping-list-row';
import EmptyState from '@/components/ui/empty-state';
import {
  useDeleteListItem,
  useProductCategories,
  useSetItemChecked,
  useShoppingList,
} from '@/hooks/useShoppingList';
import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import { groupShoppingList } from '@/lib/shopping/list-view';
import { ShoppingCart } from 'lucide-react';

interface ShoppingPageClientProps {
  userId: string;
  initialItems: ShoppingListItemJson[];
  initialCategories: ProductCategoryJson[];
}

/** The shared shopping list: add at the top, sections by category below. */
export default function ShoppingPageClient({
  userId,
  initialItems,
  initialCategories,
}: ShoppingPageClientProps) {
  const { data: items = [] } = useShoppingList(initialItems);
  const { data: categories = [] } = useProductCategories(initialCategories);
  const { mutate: setChecked } = useSetItemChecked(userId);
  const { mutate: deleteItem } = useDeleteListItem();

  const groups = groupShoppingList(items);
  const ticked = items.filter((item) => item.checkedAt !== null).length;

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <div className="mb-4 flex items-baseline justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Shopping list</h1>
        {items.length > 0 && (
          <p className="text-sm text-gray-500">
            {ticked} of {items.length} ticked
          </p>
        )}
      </div>

      <AddListItemForm categories={categories} />

      {groups.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-12 w-12" />}
          title="Nothing on the list"
          description="Add what the household needs above; it shows up on both phones."
        />
      ) : (
        <div className="mt-6 space-y-6">
          {groups.map((group) => (
            <section
              key={group.key}
              aria-labelledby={`shopping-group-${group.key}`}
            >
              <h2
                id={`shopping-group-${group.key}`}
                className="mb-2 text-sm font-semibold tracking-wide text-gray-500 uppercase"
              >
                {group.label}
              </h2>
              <ul className="divide-y rounded-lg border bg-white">
                {group.items.map((item) => (
                  <ShoppingListRow
                    key={item.id}
                    item={item}
                    userId={userId}
                    onCheckedChange={(checked) =>
                      setChecked({ id: item.id, checked })
                    }
                    onDelete={() => deleteItem(item.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
