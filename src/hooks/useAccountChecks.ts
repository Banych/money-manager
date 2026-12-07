import type { AccountCheckJson } from '@/lib/queries/account-checks';
import { useMutation, useQueryClient } from '@tanstack/react-query';

import { accountsKeys } from './useAccounts';

async function recordCheck(
  accountId: string,
  body: { bankBalance: number; setBalance?: boolean }
): Promise<AccountCheckJson> {
  const response = await fetch(`/api/accounts/${accountId}/checks`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Could not save the check');
  }
  return response.json();
}

/**
 * Record a balance check, or set the balance to the bank's figure. The page
 * renders again on success (RefreshOnChange watches every mutation), which
 * brings the new check into its list; the accounts cache is dropped since a
 * balance fix changes a balance.
 */
export function useRecordCheck(accountId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: { bankBalance: number; setBalance?: boolean }) =>
      recordCheck(accountId, body),
    onSuccess: (_check, body) => {
      if (body.setBalance) {
        queryClient.invalidateQueries({ queryKey: accountsKeys.all });
      }
    },
  });
}
