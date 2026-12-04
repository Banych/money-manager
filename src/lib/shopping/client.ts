import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type { CreateListItemInput } from '@/lib/validators/shopping.validator';

/** React Query keys for the shopping list; everything sits under 'shopping'. */
export const shoppingKeys = {
  all: ['shopping'] as const,
  list: () => [...shoppingKeys.all, 'list'] as const,
  categories: () => [...shoppingKeys.all, 'categories'] as const,
  allKinds: () => [...shoppingKeys.all, 'kinds'] as const,
  kinds: (q: string) => [...shoppingKeys.allKinds(), q] as const,
};

/** A kind suggestion as `GET /api/shopping/kinds` sends it. */
export interface KindSuggestion {
  id: string;
  name: string;
  categoryId: string | null;
}

/** A refused or failed shopping request, with the server's message. */
export class ShoppingRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
    this.name = 'ShoppingRequestError';
  }
}

async function ensureOk(response: Response): Promise<Response> {
  if (response.ok) return response;
  let message = 'Request failed';
  try {
    const body = await response.json();
    if (typeof body?.error === 'string') message = body.error;
    // A validation error says why in its details (z.flattenError's shape).
    const detail =
      body?.details?.formErrors?.[0] ??
      Object.values(body?.details?.fieldErrors ?? {}).flat()[0];
    if (typeof detail === 'string') message = detail;
  } catch {
    // Not JSON (a proxy's error page): keep the generic message.
  }
  throw new ShoppingRequestError(message, response.status);
}

const json = (body: unknown): RequestInit => ({
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export async function fetchShoppingList(): Promise<ShoppingListItemJson[]> {
  return (await ensureOk(await fetch('/api/shopping/items'))).json();
}

export async function addListItem(
  data: CreateListItemInput
): Promise<ShoppingListItemJson> {
  const response = await fetch('/api/shopping/items', {
    method: 'POST',
    ...json(data),
  });
  return (await ensureOk(response)).json();
}

export async function setItemChecked(
  id: string,
  checked: boolean
): Promise<ShoppingListItemJson> {
  const response = await fetch(
    `/api/shopping/items/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      ...json({ checked }),
    }
  );
  return (await ensureOk(response)).json();
}

/**
 * Deletes an item. A 404 counts as done: the item is gone either way (a
 * retry after a lost answer, or the partner deleted it first).
 */
export async function deleteListItem(id: string): Promise<void> {
  const response = await fetch(
    `/api/shopping/items/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
  if (response.status === 404) return;
  await ensureOk(response);
}

export async function fetchCategories(): Promise<ProductCategoryJson[]> {
  return (await ensureOk(await fetch('/api/shopping/categories'))).json();
}

export async function fetchKindSuggestions(
  q: string
): Promise<KindSuggestion[]> {
  const response = await fetch(
    `/api/shopping/kinds?q=${encodeURIComponent(q)}`
  );
  return (await ensureOk(response)).json();
}
