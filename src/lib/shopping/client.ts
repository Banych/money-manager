import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type {
  AttachableExpenseJson,
  PendingTripJson,
  TripReceiptJson,
} from '@/lib/queries/shopping-trips';
import type { StoredTripJson } from '@/lib/shopping/finish-trip';
import type {
  AddLineInput,
  CreateListItemInput,
  FinishTripInput,
  UpdateLineInput,
} from '@/lib/validators/shopping.validator';

/** React Query keys for the shopping list; everything sits under 'shopping'. */
export const shoppingKeys = {
  all: ['shopping'] as const,
  list: () => [...shoppingKeys.all, 'list'] as const,
  categories: () => [...shoppingKeys.all, 'categories'] as const,
  allKinds: () => [...shoppingKeys.all, 'kinds'] as const,
  kinds: (q: string) => [...shoppingKeys.allKinds(), q] as const,
  pendingTrips: () => [...shoppingKeys.all, 'pending-trips'] as const,
  receipt: (tripId: string) =>
    [...shoppingKeys.all, 'receipt', tripId] as const,
  shops: () => [...shoppingKeys.all, 'shops'] as const,
  products: (kindId: string) =>
    [...shoppingKeys.all, 'products', kindId] as const,
  expenses: () => [...shoppingKeys.all, 'expenses'] as const,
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

/** The response when it is OK, else a `ShoppingRequestError` with the server's message. */
export async function ensureOk(response: Response): Promise<Response> {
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

/**
 * How long a change that can wait in the offline queue may take: on a weak
 * signal a request can hang without failing, and a hung one is never
 * queued. A change cut off here may still have been saved; the queue's
 * resend is safe (`clientId` for adds and finishes, ticks are idempotent).
 */
export const WRITE_TIMEOUT_MS = 10_000;

const timeLimit = () => ({ signal: AbortSignal.timeout(WRITE_TIMEOUT_MS) });

/** A JSON request body with its content type. */
export const json = (body: unknown): RequestInit => ({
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
    ...timeLimit(),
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
      ...timeLimit(),
    }
  );
  return (await ensureOk(response)).json();
}

/**
 * Deletes an item. A 404 counts as done: the item is gone either way (a
 * retry after a lost answer, or the partner deleted it first).
 *
 * `timeLimit: false` drops the write time limit, for a caller with no queue
 * to resend through (a recipe add's Undo): there a delete cut off by the
 * limit may still have gone through, and would be reported as failed.
 */
export async function deleteListItem(
  id: string,
  { timeLimit: limited = true }: { timeLimit?: boolean } = {}
): Promise<void> {
  const response = await fetch(
    `/api/shopping/items/${encodeURIComponent(id)}`,
    { method: 'DELETE', ...(limited ? timeLimit() : {}) }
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

const path = (id: string) => encodeURIComponent(id);

/** A product of a kind, as `GET /api/shopping/products` sends it. */
export interface ProductJson {
  id: string;
  brand: string | null;
  name: string | null;
  tags: string[];
}

export async function finishTripRequest(
  input: FinishTripInput
): Promise<{ id: string; stored?: StoredTripJson }> {
  const response = await fetch('/api/shopping/trips', {
    method: 'POST',
    ...json(input),
    ...timeLimit(),
  });
  return (await ensureOk(response)).json();
}

export async function fetchPendingTrips(): Promise<PendingTripJson[]> {
  return (await ensureOk(await fetch('/api/shopping/trips'))).json();
}

export async function fetchReceipt(tripId: string): Promise<TripReceiptJson> {
  return (
    await ensureOk(await fetch(`/api/shopping/trips/${path(tripId)}`))
  ).json();
}

/** Undoes a trip; a 404 counts as done (a retry after a lost answer). */
export async function undoTripRequest(tripId: string): Promise<void> {
  const response = await fetch(`/api/shopping/trips/${path(tripId)}`, {
    method: 'DELETE',
  });
  if (response.status === 404) return;
  await ensureOk(response);
}

export async function updateReceiptLine(
  lineId: string,
  data: UpdateLineInput
): Promise<void> {
  await ensureOk(
    await fetch(`/api/shopping/lines/${path(lineId)}`, {
      method: 'PATCH',
      ...json(data),
    })
  );
}

/** Removes a receipt line; a 404 counts as done (already gone). */
export async function deleteReceiptLine(lineId: string): Promise<void> {
  const response = await fetch(`/api/shopping/lines/${path(lineId)}`, {
    method: 'DELETE',
  });
  if (response.status === 404) return;
  await ensureOk(response);
}

export async function addReceiptLine(
  tripId: string,
  data: AddLineInput
): Promise<{ id: string }> {
  const response = await fetch(`/api/shopping/trips/${path(tripId)}/lines`, {
    method: 'POST',
    ...json(data),
  });
  return (await ensureOk(response)).json();
}

export async function fetchShops(): Promise<{ id: string; name: string }[]> {
  return (await ensureOk(await fetch('/api/shopping/shops'))).json();
}

export async function fetchProducts(kindId: string): Promise<ProductJson[]> {
  return (
    await ensureOk(
      await fetch(`/api/shopping/products?kindId=${encodeURIComponent(kindId)}`)
    )
  ).json();
}

export async function fetchAttachableExpenses(): Promise<
  AttachableExpenseJson[]
> {
  return (await ensureOk(await fetch('/api/shopping/expenses'))).json();
}

/** Sets a kind's category (null for none); answers it as saved. */
export async function setKindCategory(
  kindId: string,
  categoryId: string | null
): Promise<{ categoryId: string | null }> {
  const response = await fetch(`/api/shopping/kinds/${path(kindId)}`, {
    method: 'PATCH',
    ...json({ categoryId }),
  });
  return (await ensureOk(response)).json();
}

/** Replaces a product's tags; answers the tags as saved. */
export async function setProductTags(
  productId: string,
  tags: string[]
): Promise<{ tags: string[] }> {
  const response = await fetch(`/api/shopping/products/${path(productId)}`, {
    method: 'PATCH',
    ...json({ tags }),
  });
  return (await ensureOk(response)).json();
}
