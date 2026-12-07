import { z } from 'zod';

import { accountBalance } from '@/lib/validators/account.validator';

/**
 * A balance check: the bank app's figure, and whether to set the account's
 * balance to it (the balance fix). The app's figure is never taken from the
 * client: the server works it out.
 */
export const accountCheckValidator = z.object({
  bankBalance: accountBalance,
  setBalance: z.boolean().optional(),
});

export type AccountCheckData = z.infer<typeof accountCheckValidator>;
