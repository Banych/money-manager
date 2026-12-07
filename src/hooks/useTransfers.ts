import { accountsKeys } from '@/hooks/useAccounts';
import { transactionsKeys } from '@/hooks/useTransactions';
import type { TransferJson } from '@/lib/queries/transfers';
import {
  transferErrorMessage,
  type TransferEditBody,
} from '@/lib/transfers/view';
import { useMutation, useQueryClient } from '@tanstack/react-query';

async function send(url: string, init: RequestInit): Promise<Response> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(transferErrorMessage(res.status, body));
  }
  return res;
}

/** Both sides change both accounts' entries and balances. */
function useRefreshMoney() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: transactionsKeys.all });
    void queryClient.invalidateQueries({ queryKey: accountsKeys.all });
  };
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
