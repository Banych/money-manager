import {
  amountPaidLabel,
  effectiveFinishMode,
  finishBlockedReason,
  startAccountId,
  tripFinishedMessage,
  type FinishState,
  type StoredTripJson,
} from '@/lib/shopping/finish-trip';
import { describe, expect, it } from 'vitest';

const ready: FinishState = {
  shopName: 'Lidl',
  mode: 'log',
  online: true,
  expenseListed: false,
  hasExpenses: false,
  accountId: 'acc-1',
  amountText: '42,10',
  amountValid: true,
  pending: false,
};

describe('startAccountId', () => {
  const accounts = [{ id: 'cash' }, { id: 'bank' }];

  it('starts on the remembered account', () => {
    expect(startAccountId(accounts, 'bank')).toBe('bank');
  });

  it('ignores a remembered account that no longer exists', () => {
    expect(startAccountId(accounts, 'gone')).toBe('');
    expect(startAccountId([{ id: 'cash' }], 'gone')).toBe('cash');
  });

  it('takes the only account when nothing is remembered', () => {
    expect(startAccountId([{ id: 'cash' }])).toBe('cash');
  });

  it('starts empty with several accounts and nothing remembered', () => {
    expect(startAccountId(accounts)).toBe('');
    expect(startAccountId([])).toBe('');
  });
});

describe('amountPaidLabel', () => {
  it("names the chosen account's currency", () => {
    expect(amountPaidLabel('PLN')).toBe('Amount paid (PLN)');
  });

  it('says only "Amount paid" without an account', () => {
    expect(amountPaidLabel(undefined)).toBe('Amount paid');
    expect(amountPaidLabel(null)).toBe('Amount paid');
  });
});

describe('effectiveFinishMode', () => {
  it('keeps the picked mode online', () => {
    expect(effectiveFinishMode('attach', true)).toBe('attach');
    expect(effectiveFinishMode('log', true)).toBe('log');
  });

  it('is always "log" without signal', () => {
    expect(effectiveFinishMode('attach', false)).toBe('log');
  });
});

describe('finishBlockedReason', () => {
  it('is null when the trip can be finished', () => {
    expect(finishBlockedReason(ready)).toBeNull();
  });

  it('asks for the shop first', () => {
    expect(finishBlockedReason({ ...ready, shopName: '', accountId: '' })).toBe(
      'Type or pick the shop.'
    );
  });

  it('asks for the account before the amount', () => {
    expect(
      finishBlockedReason({
        ...ready,
        accountId: '',
        amountText: '',
        amountValid: false,
      })
    ).toBe('Choose the account it was paid from.');
  });

  it('asks for an amount when none is typed', () => {
    expect(
      finishBlockedReason({ ...ready, amountText: '  ', amountValid: false })
    ).toBe('Type the amount paid.');
  });

  it('says how to type an amount it cannot read', () => {
    expect(
      finishBlockedReason({
        ...ready,
        amountText: '12.345',
        amountValid: false,
      })
    ).toBe('Type the amount as a number above zero, at most 2 decimals.');
  });

  it('asks for an expense to attach', () => {
    expect(
      finishBlockedReason({
        ...ready,
        mode: 'attach',
        hasExpenses: true,
        expenseListed: false,
      })
    ).toBe('Pick the expense this trip paid for.');
    expect(
      finishBlockedReason({
        ...ready,
        mode: 'attach',
        hasExpenses: true,
        expenseListed: true,
      })
    ).toBeNull();
  });

  it('adds nothing when there is no expense to attach (the dialog says so)', () => {
    expect(
      finishBlockedReason({ ...ready, mode: 'attach', hasExpenses: false })
    ).toBeNull();
  });

  it('offline with "Already logged" picked asks for the account, not an expense', () => {
    expect(
      finishBlockedReason({
        ...ready,
        mode: 'attach',
        online: false,
        hasExpenses: true,
        expenseListed: false,
        accountId: '',
      })
    ).toBe('Choose the account it was paid from.');
  });

  it('says nothing while the finish is being sent', () => {
    expect(
      finishBlockedReason({ ...ready, shopName: '', pending: true })
    ).toBeNull();
  });
});

describe('tripFinishedMessage', () => {
  const sent = {
    shopName: 'Lidl',
    payment: {
      mode: 'log' as const,
      accountId: 'cash',
      amount: 12.3,
      date: '2026-12-27T10:00:00.000Z',
    },
    currency: 'EUR',
  };
  const attach = {
    shopName: 'Lidl',
    payment: { mode: 'attach' as const, transactionId: 'tx-1' },
  };
  const stored: StoredTripJson = {
    shopName: 'Lidl',
    payment: {
      transactionId: 'tx-1',
      logged: true,
      amount: 12.3,
      account: { id: 'cash', name: 'Cash', currency: 'EUR' },
    },
  };

  it('names the expense a new trip logged', () => {
    expect(tripFinishedMessage(sent)).toEqual({
      message: 'Expense of €12.30 added.',
    });
    expect(tripFinishedMessage(attach)).toEqual({
      message: 'Trip saved with the expense already logged.',
    });
  });

  it('says the same for a resend of the same values', () => {
    expect(tripFinishedMessage(sent, stored)).toEqual(
      tripFinishedMessage(sent)
    );
    expect(tripFinishedMessage({ ...sent, shopName: 'LIDL' }, stored)).toEqual(
      tripFinishedMessage(sent)
    );
    expect(tripFinishedMessage(attach, stored)).toEqual(
      tripFinishedMessage(attach)
    );
  });

  it.each([
    ['amount', { ...sent, payment: { ...sent.payment, amount: 45.6 } }],
    ['account', { ...sent, payment: { ...sent.payment, accountId: 'bank' } }],
    ['shop', { ...sent, shopName: 'Aldi' }],
    [
      'attached expense',
      { ...attach, payment: { ...attach.payment, transactionId: 'tx-2' } },
    ],
  ])('names the stored trip when the %s was changed', (_, changed) => {
    expect(tripFinishedMessage(changed, stored)).toEqual({
      message: 'Trip already saved: €12.30 from Cash at Lidl.',
      description:
        'An earlier try had saved it; what you sent now was not kept.',
    });
  });

  // Attached first, then "Log it now" with the same values: nothing is added.
  it('does not say an attached expense was added', () => {
    const attached = {
      ...stored,
      payment: { ...stored.payment!, logged: false },
    };
    expect(tripFinishedMessage(sent, attached).message).toBe(
      'Trip already saved: €12.30 from Cash at Lidl.'
    );
    expect(tripFinishedMessage(attach, attached)).toEqual(
      tripFinishedMessage(attach)
    );
  });

  it('claims no amount once the stored expense is deleted', () => {
    expect(tripFinishedMessage(sent, { ...stored, payment: null })).toEqual({
      message: 'Trip at Lidl already saved.',
      description: 'Its expense was deleted since, and no new one was logged.',
    });
  });
});
