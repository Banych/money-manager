import { describe, expect, it } from 'vitest';

import {
  accountDeleteError,
  accountDeleteFailure,
  AccountEntriesChangedError,
  canConfirmDelete,
  deleteAccountWarning,
  needsTypedName,
  parseShownEntries,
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

describe('accountDeleteError on a 409', () => {
  it('does not blame the balance for another refusal', () => {
    expect(accountDeleteError(409, { error: 'EntriesChanged' })).toBe(
      'The entries on this account have changed. Reload the page and try again.'
    );
    expect(accountDeleteError(409, null)).toBe('Failed to delete account');
    // A code the app does not know is never shown as it is.
    expect(accountDeleteError(409, { error: 'SomethingNew' })).toBe(
      'Failed to delete account'
    );
  });
});

describe('accountDeleteFailure', () => {
  it('carries the new count when the entries changed', () => {
    const failure = accountDeleteFailure(409, {
      error: 'EntriesChanged',
      entryCount: 2,
    });
    expect(failure).toBeInstanceOf(AccountEntriesChangedError);
    expect((failure as AccountEntriesChangedError).entryCount).toBe(2);
    expect(failure.message).toBe(
      'The entries on this account have changed. Check what will be deleted and confirm again.'
    );
  });

  it('is a plain error for everything else', () => {
    for (const [status, body, message] of [
      [409, { error: 'EntriesChanged' }, /Reload the page/],
      [409, { error: 'NonZeroBalance', balance: 1 }, /must be zero/],
      [500, null, /Failed to delete/],
    ] as const) {
      const failure = accountDeleteFailure(status, body);
      expect(failure).not.toBeInstanceOf(AccountEntriesChangedError);
      expect(failure.message).toMatch(message);
    }
  });
});

describe('parseShownEntries', () => {
  it('reads a whole number and nothing else', () => {
    expect(parseShownEntries('0')).toBe(0);
    expect(parseShownEntries('48')).toBe(48);
    for (const value of [null, '', ' ', '-1', '1.5', '1e3', 'two']) {
      expect(parseShownEntries(value)).toBeNull();
    }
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
