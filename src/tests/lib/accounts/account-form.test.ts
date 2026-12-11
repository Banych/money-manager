import { describe, expect, it } from 'vitest';
import {
  accountPath,
  editAccountBody,
  parseOpeningBalance,
} from '@/lib/accounts/account-form';

describe('parseOpeningBalance', () => {
  it('reads an empty field as 0, not as an error', () => {
    expect(parseOpeningBalance('')).toBe(0);
    expect(parseOpeningBalance('   ')).toBe(0);
  });

  it('keeps a leading minus for money owed', () => {
    expect(parseOpeningBalance('-300')).toBe(-300);
    expect(parseOpeningBalance('−12,50')).toBe(-12.5);
  });

  it('takes a comma or a point', () => {
    expect(parseOpeningBalance('120,50')).toBe(120.5);
    expect(parseOpeningBalance('120.50')).toBe(120.5);
  });

  it('refuses text that is not an amount', () => {
    expect(parseOpeningBalance('abc')).toBeUndefined();
    expect(parseOpeningBalance('-')).toBeUndefined();
    expect(parseOpeningBalance('1.234')).toBeUndefined();
  });
});

describe('accountPath', () => {
  it("is the account's page, the id escaped", () => {
    expect(accountPath('cabc123')).toBe('/accounts/cabc123');
    expect(accountPath('a/b')).toBe('/accounts/a%2Fb');
  });
});

describe('editAccountBody', () => {
  it('never sends a balance', () => {
    expect(
      editAccountBody({
        id: 'c1',
        name: 'Wallet',
        currency: 'EUR',
        type: 'CASH',
        balance: 12,
      })
    ).toEqual({ id: 'c1', name: 'Wallet', currency: 'EUR', type: 'CASH' });
  });
});
