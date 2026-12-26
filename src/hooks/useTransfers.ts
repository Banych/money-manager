import { accountsKeys } from '@/hooks/useAccounts';
import { transactionsKeys } from '@/hooks/useTransactions';
import { countSavedChanges } from '@/lib/change-count';
import type { TransferJson } from '@/lib/queries/transfers';
import { WRITE_TIMEOUT_MS } from '@/lib/shopping/client';
import type { CreateTransferBody } from '@/lib/transaction-entry';
import {
  ENTRY_SEND_OPTIONS,
  GATEWAY_STATUSES,
} from '@/lib/transactions/entry-client';
import {
  TRANSFER_NO_ANSWER_MESSAGE,
  transferErrorMessage,
  type TransferEditBody,
} from '@/lib/transfers/view';
import {
  onlineManager,
  useMutation,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';

async function send(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(transferErrorMessage(res.status, body));
  }
  return res;
}

/**
 * Posts a new transfer. With no answer (a failed fetch, the time limit, a
 * gateway error) it may still have been saved, and the error says so.
 */
async function postTransfer(body: CreateTransferBody): Promise<TransferJson> {
  const noAnswer = () => new Error(TRANSFER_NO_ANSWER_MESSAGE);
  let res: Response;
  try {
    res = await fetch('/api/transfers', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // On a weak signal a request can hang without failing.
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
  } catch {
    throw noAnswer();
  }
  if (GATEWAY_STATUSES.has(res.status)) throw noAnswer();
  if (!res.ok) {
    const refusal = await res.json().catch(() => null);
    throw new Error(transferErrorMessage(res.status, refusal));
  }
  try {
    return (await res.json()) as TransferJson;
  } catch {
    // The time limit also covers the body.
    throw noAnswer();
  }
}

/** Both sides change both accounts' entries and balances. */
function useRefreshMoney() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
    void queryClient.invalidateQueries({ queryKey: accountsKeys.all });
  };
}

/**
 * After a transfer with no answer, which may have been saved: renders the
 * server pages' balances again (`RefreshOnChange`), but only once a request
 * has got through. `router.refresh()` with no network falls back to loading
 * the page, which would drop the open form and its transfer's id.
 */
async function refreshOnceReachable(queryClient: QueryClient) {
  if (!onlineManager.isOnline()) {
    const stop = onlineManager.subscribe((online) => {
      if (!online) return;
      stop();
      void refreshOnceReachable(queryClient);
    });
    return;
  }
  try {
    await queryClient.invalidateQueries(
      // The form may be gone, and its accounts query with no reader.
      // Lists only: a detail put there by an edit has no fetcher and throws.
      { queryKey: accountsKeys.lists(), refetchType: 'all' },
      { throwOnError: true }
    );
  } catch {
    return;
  }
  // A query paused by a signal that dropped meanwhile does not throw.
  if (onlineManager.isOnline()) countSavedChanges();
  else void refreshOnceReachable(queryClient);
}

/** Marks a transfer being saved, so the "+" form can hold its toggle. */
export const createTransferKey = ['transfers', 'create'] as const;

/**
 * `POST /api/transfers`, sent once per tap (no React Query retry); the error
 * is a sentence to show. `saved` and `failed` run even after the form
 * unmounted, where a per-call callback does not.
 */
export function useCreateTransfer({
  saved,
  failed,
}: {
  saved?: (body: CreateTransferBody) => void;
  failed?: (error: Error) => void;
} = {}) {
  const queryClient = useQueryClient();
  const refresh = useRefreshMoney();
  return useMutation({
    mutationKey: createTransferKey,
    mutationFn: postTransfer,
    ...ENTRY_SEND_OPTIONS,
    onSuccess: (_transfer, body) => {
      refresh();
      saved?.(body);
    },
    onError: (error) => {
      refresh();
      if (error.message === TRANSFER_NO_ANSWER_MESSAGE) {
        void refreshOnceReachable(queryClient);
      }
      failed?.(error);
    },
  });
}

/** `PUT /api/transfers/[id]`; the error is a sentence to show. */
export function useUpdateTransfer() {
  const refresh = useRefreshMoney();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: TransferEditBody }) =>
      (await (
        await send(`/api/transfers/${id}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        })
      ).json()) as TransferJson,
    onSuccess: refresh,
  });
}

/** `DELETE /api/transfers/[id]`: both sides go. */
export function useDeleteTransfer() {
  const refresh = useRefreshMoney();
  return useMutation({
    mutationFn: async (id: string) => {
      await send(`/api/transfers/${id}`, { method: 'DELETE' });
    },
    onSuccess: refresh,
  });
}
