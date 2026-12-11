import { describe, expect, it } from 'vitest';

import {
  accountDeleteError,
  canConfirmDelete,
  deleteAccountWarning,
  needsTypedName,
} from '@/lib/account-delete';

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

describe('needsTypedName', () => {
  it('asks for the name only when the account has entries', () => {
    expect(needsTypedName(0)).toBe(false);
    expect(needsTypedName(1)).toBe(true);
    expect(needsTypedName(48)).toBe(true);
  });

  it('no longer depends on the length of the name', () => {
    // The old rule asked for names longer than 12 characters.
    expect(canConfirmDelete(0, '', 'Revolut Savings')).toBe(true);
    expect(canConfirmDelete(3, '', 'Caixa')).toBe(false);
  });
});

describe('canConfirmDelete', () => {
  it('waits for the exact name when there are entries', () => {
    expect(canConfirmDelete(48, 'Caix', 'Caixa')).toBe(false);
    expect(canConfirmDelete(48, 'caixa', 'Caixa')).toBe(false);
    expect(canConfirmDelete(48, 'Caixa', 'Caixa')).toBe(true);
  });

  it('forgives spaces around the typed name', () => {
    expect(canConfirmDelete(48, ' Caixa ', 'Caixa')).toBe(true);
  });

  it('does not accept an empty name for an account with entries', () => {
    expect(canConfirmDelete(1, '   ', 'Caixa')).toBe(false);
  });
});

describe('deleteAccountWarning', () => {
  it('names the account and how many entries go with it', () => {
    expect(deleteAccountWarning('Caixa', 48)).toBe(
      'Deleting Caixa removes its 48 entries. This cannot be undone.'
    );
    expect(deleteAccountWarning('Caixa', 1)).toBe(
      'Deleting Caixa removes its 1 entry. This cannot be undone.'
    );
  });

  it('says an empty account has no entries', () => {
    expect(deleteAccountWarning('Cash', 0)).toBe(
      'Cash has no entries. Deleting it cannot be undone.'
    );
  });
});
