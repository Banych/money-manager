import { describe, expect, it } from 'vitest';

import { FinancialAccountType } from '@/generated/prisma';
import {
  createAccountValidator,
  editAccountFormValidator,
  updateAccountValidator,
} from '@/lib/validators/account.validator';

const validAccount = {
  name: 'Main card',
  balance: 120.5,
  currency: 'EUR',
  type: FinancialAccountType.BANK_ACCOUNT,
};

const accountId = 'clh3am8ar0000qzrmn7q1d2k5';

describe('createAccountValidator', () => {
  it('accepts a valid account', () => {
    expect(createAccountValidator.parse(validAccount)).toEqual(validAccount);
  });

  it('accepts a short name, trimmed', () => {
    expect(
      createAccountValidator.parse({ ...validAccount, name: ' N26 ' }).name
    ).toBe('N26');
    expect(
      createAccountValidator.safeParse({ ...validAccount, name: 'X' }).success
    ).toBe(true);
  });

  it('rejects a blank name', () => {
    const result = createAccountValidator.safeParse({
      ...validAccount,
      name: '   ',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]).toMatchObject({
      path: ['name'],
      message: 'Name is required',
    });
  });

  it('rejects an empty currency', () => {
    const result = createAccountValidator.safeParse({
      ...validAccount,
      currency: '',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['currency']);
  });

  it('rejects an unknown account type', () => {
    expect(
      createAccountValidator.safeParse({ ...validAccount, type: 'PIGGY_BANK' })
        .success
    ).toBe(false);
  });

  it.each([FinancialAccountType.CASH, FinancialAccountType.PREPAID])(
    'rejects a negative balance on a %s account',
    (type) => {
      const result = createAccountValidator.safeParse({
        ...validAccount,
        type,
        balance: -0.01,
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0]).toMatchObject({
        path: ['balance'],
        message: 'Cash and prepaid accounts cannot have negative balances',
      });
    }
  );

  it.each([FinancialAccountType.CASH, FinancialAccountType.PREPAID])(
    'accepts a zero balance on a %s account',
    (type) => {
      expect(
        createAccountValidator.safeParse({ ...validAccount, type, balance: 0 })
          .success
      ).toBe(true);
    }
  );

  it.each([
    FinancialAccountType.CREDIT_CARD,
    FinancialAccountType.BANK_ACCOUNT,
  ])('accepts a negative balance on a %s account', (type) => {
    expect(
      createAccountValidator.safeParse({
        ...validAccount,
        type,
        balance: -250,
      }).success
    ).toBe(true);
  });
});

describe('updateAccountValidator', () => {
  it('accepts an id alone', () => {
    expect(updateAccountValidator.parse({ id: accountId })).toStrictEqual({
      id: accountId,
    });
  });

  it('rejects an id that is not a cuid', () => {
    const result = updateAccountValidator.safeParse({ id: 'account-1' });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe('Invalid account ID format');
  });

  it('rejects a negative balance sent together with a cash type', () => {
    const result = updateAccountValidator.safeParse({
      id: accountId,
      balance: -5,
      type: FinancialAccountType.CASH,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['balance']);
  });

  it('accepts a negative balance sent without a type', () => {
    // The rule only applies when both fields are in the request; the stored
    // type of the account is not checked here.
    expect(
      updateAccountValidator.safeParse({ id: accountId, balance: -5 }).success
    ).toBe(true);
  });
});

describe('account balance cap', () => {
  it.each([1_000_000_000, -1_000_000_000])('accepts %s', (balance) => {
    expect(
      createAccountValidator.safeParse({
        ...validAccount,
        type: FinancialAccountType.CREDIT_CARD,
        balance,
      }).success
    ).toBe(true);
    expect(
      updateAccountValidator.safeParse({ id: accountId, balance }).success
    ).toBe(true);
  });

  it.each([
    [1_000_000_000.01, 'Balance cannot exceed 1,000,000,000'],
    [-1_000_000_000.01, 'Balance cannot be below -1,000,000,000'],
  ])('rejects %s', (balance, message) => {
    const created = createAccountValidator.safeParse({
      ...validAccount,
      type: FinancialAccountType.CREDIT_CARD,
      balance,
    });
    expect(created.error?.issues[0].message).toBe(message);
    const updated = updateAccountValidator.safeParse({
      id: accountId,
      balance,
    });
    expect(updated.error?.issues[0].message).toBe(message);
  });
});

describe('editAccountFormValidator', () => {
  const wallet = {
    id: accountId,
    name: 'Wallet',
    balance: -12.5,
    currency: 'EUR',
    type: FinancialAccountType.CASH,
  };
  const form = editAccountFormValidator({
    balance: -12.5,
    type: FinancialAccountType.CASH,
  });

  it('lets a cash account already below zero be renamed', () => {
    expect(form.safeParse({ ...wallet, name: 'Pocket' }).success).toBe(true);
  });

  it('refuses setting a negative balance on a cash account', () => {
    const result = form.safeParse({ ...wallet, balance: -20 });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['balance']);
  });

  it('refuses turning a negative account into cash or prepaid', () => {
    const card = editAccountFormValidator({
      balance: -12.5,
      type: FinancialAccountType.CREDIT_CARD,
    });
    expect(
      card.safeParse({ ...wallet, type: FinancialAccountType.PREPAID }).success
    ).toBe(false);
    expect(
      card.safeParse({ ...wallet, type: FinancialAccountType.CREDIT_CARD })
        .success
    ).toBe(true);
  });

  it('refuses a blank name', () => {
    expect(form.safeParse({ ...wallet, name: ' ' }).success).toBe(false);
  });

  it('puts a type change refusal on the type when no balance is sent', () => {
    // The edit form sends no balance: the error must land on a field it has.
    const card = editAccountFormValidator({
      balance: -50,
      type: FinancialAccountType.CREDIT_CARD,
    });
    const { balance: _balance, ...withoutBalance } = wallet;
    void _balance;
    const result = card.safeParse({
      ...withoutBalance,
      type: FinancialAccountType.CASH,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(['type']);
    expect(result.error?.issues[0].message).toBe(
      'Cash and prepaid accounts cannot have negative balances'
    );
  });
});
