import { describe, expect, it } from 'vitest';

import type { TransferJson } from '@/lib/queries/transfers';
import {
  transferEditBody,
  transferEditDraft,
  transferErrorMessage,
  transferFailedMessage,
  TRANSFER_NO_ANSWER_MESSAGE,
  transferIdOf,
} from '@/lib/transfers/view';

const side = (accountId: string, currency: string, amount: number) => ({
  transactionId: 't-' + accountId,
  accountId,
  accountName: accountId,
  currency,
  amount,
});
const transfer = (over: Partial<TransferJson> = {}): TransferJson => ({
  id: 'tr1',
  date: '2026-12-06T10:00:00.000Z',
  description: 'Top-up',
  by: 'Vlad',
  out: side('Bank', 'EUR', 100),
  in: side('Savings', 'EUR', 100),
  ...over,
});

describe('transferIdOf', () => {
  it('names the transfer a row is a side of, else null', () => {
    expect(transferIdOf({ transferOut: { id: 'a' }, transferIn: null })).toBe(
      'a'
    );
    expect(transferIdOf({ transferOut: null, transferIn: { id: 'b' } })).toBe(
      'b'
    );
    expect(transferIdOf({ transferOut: null, transferIn: null })).toBeNull();
  });
});

describe('transferEditDraft', () => {
  it('starts from the amount sent, the date and the note', () => {
    expect(transferEditDraft(transfer())).toEqual({
      amount: '100.00',
      received: null,
      date: '2026-12-06T10:00:00.000Z',
      note: 'Top-up',
    });
  });

  it('asks for the amount received only across currencies', () => {
    const t = transfer({ in: side('Zloty', 'PLN', 430.5) });
    expect(transferEditDraft(t).received).toBe('430.50');
  });

  it('edits the side left of a half transfer', () => {
    const t = transfer({ out: null, in: side('Savings', 'EUR', 40) });
    expect(transferEditDraft(t)).toMatchObject({
      amount: '40.00',
      received: null,
    });
  });
});

describe('transferEditBody', () => {
  const draft = {
    amount: '12,5',
    received: null,
    date: '2026-12-06T10:00:00.000Z',
    note: '',
  };

  it('sends the amount, date and a cleared note', () => {
    expect(transferEditBody(draft)).toEqual({
      body: {
        amount: 12.5,
        date: '2026-12-06T10:00:00.000Z',
        description: null,
      },
    });
  });

  it('sends the amount received when it is asked for', () => {
    expect(
      transferEditBody({ ...draft, received: '54.10', note: ' Rent ' }).body
    ).toEqual({
      amount: 12.5,
      receivedAmount: 54.1,
      date: '2026-12-06T10:00:00.000Z',
      description: 'Rent',
    });
  });

  it('refuses an amount that is not one', () => {
    expect(transferEditBody({ ...draft, amount: '' }).error).toBe(
      'Enter the amount, like 12.50'
    );
    expect(transferEditBody({ ...draft, received: 'abc' }).error).toBe(
      'Enter the amount received, like 12.50'
    );
    expect(transferEditBody({ ...draft, amount: '0' }).error).toBe(
      'Enter the amount, like 12.50'
    );
  });
});

describe('transferFailedMessage', () => {
  it('says to check the account after no answer, never to tap again', () => {
    const message = transferFailedMessage(TRANSFER_NO_ANSWER_MESSAGE);
    expect(message).toContain('may have been saved');
    expect(message).toContain('check the account');
    expect(message).not.toContain('Tap');
  });

  it('keeps the reason of a refusal', () => {
    expect(transferFailedMessage('One of the accounts no longer exists.')).toBe(
      'Transfer not saved. One of the accounts no longer exists.'
    );
    const generic = transferErrorMessage(500, null);
    expect(transferFailedMessage(generic)).toBe(generic);
  });
});

describe('transferErrorMessage', () => {
  it('explains a transfer changed under the edit', () => {
    expect(transferErrorMessage(409, { error: 'TransferChanged' })).toBe(
      'An account of this transfer was deleted meanwhile. Reload and try again.'
    );
  });

  it("passes the server's sentence on, else a generic one", () => {
    expect(
      transferErrorMessage(400, {
        error: 'Both sides of a transfer in one currency move the same amount',
      })
    ).toBe('Both sides of a transfer in one currency move the same amount');
    expect(transferErrorMessage(404, { error: 'Not found' })).toBe(
      'This transfer no longer exists.'
    );
    expect(transferErrorMessage(404, { error: 'Account not found' })).toBe(
      'One of the accounts no longer exists.'
    );
    expect(
      transferErrorMessage(400, {
        error: 'Invalid data',
        details: {
          formErrors: [],
          fieldErrors: { amount: ['Amount cannot exceed 1,000,000'] },
        },
      })
    ).toBe('Amount cannot exceed 1,000,000');
    expect(transferErrorMessage(400, { error: 'Invalid data' })).toBe(
      'The transfer could not be saved.'
    );
    expect(transferErrorMessage(500, null)).toBe(
      'The transfer could not be saved.'
    );
  });
});
