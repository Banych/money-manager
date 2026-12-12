import {
  amountPaidLabel,
  effectiveFinishMode,
  finishBlockedReason,
  startAccountId,
  type FinishState,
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
