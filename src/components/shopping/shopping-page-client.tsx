'use client';

import AddListItemForm from '@/components/shopping/add-list-item-form';
import FinishTripDialog from '@/components/shopping/finish-trip-dialog';
import PendingTrips from '@/components/shopping/pending-trips';
import ShoppingListRow from '@/components/shopping/shopping-list-row';
import { Button } from '@/components/ui/button';
import EmptyState from '@/components/ui/empty-state';
import {
  useDeleteListItem,
  useProductCategories,
  useShoppingList,
} from '@/hooks/useShoppingList';
import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import { groupShoppingList } from '@/lib/shopping/list-view';
import { ShoppingCart } from 'lucide-react';
import { useState } from 'react';

interface ShoppingPageClientProps {
  userId: string;
  initialItems: ShoppingListItemJson[];
  initialCategories: ProductCategoryJson[];
  initialPendingTrips: PendingTripJson[];
}

/** The shared shopping list: add at the top, sections by category below. */
export default function ShoppingPageClient({
  userId,
  initialItems,
  initialCategories,
  initialPendingTrips,
}: ShoppingPageClientProps) {
  const [finishing, setFinishing] = useState(false);
  const { data: items = [] } = useShoppingList(initialItems);
  const { data: categories = [] } = useProductCategories(initialCategories);
  const { mutate: deleteItem } = useDeleteListItem(userId);

  const groups = groupShoppingList(items);
  const ticked = items.filter((item) => item.checkedAt !== null).length;
  // A trip takes only your own ticks (shopping spec, both shopping at once).
  const myTicked = items.filter(
    (item) => item.checkedAt !== null && item.checkedById === userId
  ).length;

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

      {myTicked > 0 && (
        <Button
          type="button"
          className="mt-4 h-11 w-full"
          onClick={() => setFinishing(true)}
        >
          Finish trip ({myTicked})
        </Button>
      )}
      <FinishTripDialog
        open={finishing}
        onOpenChange={setFinishing}
        tickedCount={myTicked}
      />

      <PendingTrips initialTrips={initialPendingTrips} />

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
                    onDelete={() => deleteItem(item)}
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
