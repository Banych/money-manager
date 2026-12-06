import { describe, expect, it } from 'vitest';

import { accountDeleteError } from '@/lib/account-delete';

describe('accountDeleteError', () => {
  it('reads the 409 for a balance that is not zero as a sentence', () => {
    expect(
      accountDeleteError(409, {
        error: 'NonZeroBalance',
        message: 'Account balance must be zero before deletion.',
        balance: 12.3,
      })
    ).toBe('Balance must be zero before deletion.');
  });

  it("passes another error's text on, else a generic one", () => {
    expect(accountDeleteError(404, { error: 'Account not found' })).toBe(
      'Account not found'
    );
    expect(accountDeleteError(500, null)).toBe('Failed to delete account');
  });
});
