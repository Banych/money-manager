import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import type { AddPreview } from '@/lib/shopping/offline-queue';
import type { CreateListItemInput } from '@/lib/validators/shopping.validator';

/** The add an "Undo" after a delete sends, or leaves in the offline queue. */
export interface Readd {
  input: CreateListItemInput & { clientId: string };
  /** How the list shows the item while the add waits. */
  preview: AddPreview;
  /** Whether it comes back ticked: only when the tick was `userId`'s own. */
  ticked: boolean;
}

/**
 * What puts a deleted item back: a new item with the same kind, product,
 * quantity and note. `clientId` is the new item's, one per delete, so a
 * second tap or a resend after a lost answer adds nothing more.
 */
export function readdItem(
  item: ShoppingListItemJson,
  userId: string,
  clientId: string
): Readd {
  return {
    input: {
      clientId,
      kindId: item.kind.id,
      ...(item.product ? { productId: item.product.id } : {}),
      ...(item.quantity !== null && item.unit !== null
        ? { quantity: item.quantity, unit: item.unit }
        : {}),
      ...(item.note ? { note: item.note } : {}),
    },
    preview: {
      kindName: item.kind.name,
      category: item.kind.category,
      product: item.product
        ? { brand: item.product.brand, name: item.product.name }
        : null,
    },
    ticked: item.checkedAt !== null && item.checkedById === userId,
  };
}
