import { TransactionType } from '@/generated/prisma';
import {
  categoryForType,
  LAST_ENTRY_KEY,
  parseAmountInput,
  pickDefaultAccountId,
  readLastEntry,
  rememberEntry,
} from '@/lib/transaction-entry';
import { describe, expect, it } from 'vitest';

const memoryStorage = (initial: Record<string, string> = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
};

describe('parseAmountInput', () => {
  it('is undefined while empty, so the form says the amount is required', () => {
    expect(parseAmountInput('')).toBeUndefined();
    expect(parseAmountInput('  ')).toBeUndefined();
  });

  it('reads a point or a comma as the decimal separator', () => {
    expect(parseAmountInput('12.5')).toBe(12.5);
    expect(parseAmountInput('12,50')).toBe(12.5);
    expect(parseAmountInput('0,99')).toBe(0.99);
    expect(parseAmountInput('.5')).toBe(0.5);
    expect(parseAmountInput('7.')).toBe(7);
  });

  it('is NaN for anything else', () => {
    expect(parseAmountInput('abc')).toBeNaN();
    expect(parseAmountInput('1.2.3')).toBeNaN();
    expect(parseAmountInput('1,2,3')).toBeNaN();
    expect(parseAmountInput('-5')).toBeNaN();
    expect(parseAmountInput('.')).toBeNaN();
    expect(parseAmountInput('1e3')).toBeNaN();
  });

  it('refuses more than two decimals rather than rounding them away', () => {
    expect(parseAmountInput('1,234')).toBeNaN();
    expect(parseAmountInput('12.345')).toBeNaN();
    expect(parseAmountInput('.123')).toBeNaN();
    expect(parseAmountInput('12.34')).toBe(12.34);
  });
});

describe('categoryForType', () => {
  it("keeps a category that belongs to the type and clears one that doesn't", () => {
    expect(categoryForType(TransactionType.EXPENSE, 'Shopping')).toBe(
      'Shopping'
    );
    expect(categoryForType(TransactionType.INCOME, 'Shopping')).toBe('');
    expect(categoryForType(TransactionType.EXPENSE, 'Salary')).toBe('');
    expect(categoryForType(TransactionType.INCOME, 'Other')).toBe('Other');
    expect(categoryForType(TransactionType.INCOME, undefined)).toBe('');
  });
});

describe('pickDefaultAccountId', () => {
  const accounts = [{ id: 'a' }, { id: 'b' }];

  it('prefers the requested account, then the last used one', () => {
    expect(pickDefaultAccountId(accounts, 'b', 'a')).toBe('b');
    expect(pickDefaultAccountId(accounts, undefined, 'a')).toBe('a');
  });

  it('skips accounts that no longer exist', () => {
    expect(pickDefaultAccountId(accounts, 'gone', 'b')).toBe('b');
    expect(pickDefaultAccountId(accounts, undefined, 'gone')).toBe('');
  });

  it('takes the only account when nothing else applies', () => {
    expect(pickDefaultAccountId([{ id: 'a' }])).toBe('a');
    expect(pickDefaultAccountId([])).toBe('');
  });
});

describe('last entry storage', () => {
  it('remembers the account and the category per type', () => {
    const storage = memoryStorage();
    rememberEntry(storage, {
      accountId: 'a',
      type: TransactionType.EXPENSE,
      category: 'Shopping',
    });
    rememberEntry(storage, {
      accountId: 'b',
      type: TransactionType.INCOME,
      category: 'Salary',
    });

    expect(readLastEntry(storage)).toEqual({
      accountId: 'b',
      category: { EXPENSE: 'Shopping', INCOME: 'Salary' },
    });
  });

  it('forgets the remembered category when an entry has none', () => {
    const storage = memoryStorage();
    rememberEntry(storage, {
      accountId: 'a',
      type: TransactionType.EXPENSE,
      category: 'Shopping',
    });
    rememberEntry(storage, { accountId: 'a', type: TransactionType.EXPENSE });

    expect(readLastEntry(storage).category).toEqual({});
  });

  it('reads nothing from missing, broken or foreign data', () => {
    expect(readLastEntry(undefined)).toEqual({});
    expect(readLastEntry(memoryStorage())).toEqual({});
    expect(readLastEntry(memoryStorage({ [LAST_ENTRY_KEY]: '{oops' }))).toEqual(
      {}
    );
    expect(readLastEntry(memoryStorage({ [LAST_ENTRY_KEY]: '7' }))).toEqual({});
    expect(
      readLastEntry(memoryStorage({ [LAST_ENTRY_KEY]: '{"accountId":3}' }))
    ).toEqual({ accountId: undefined, category: undefined });
  });

  it('ignores a storage that throws', () => {
    const throwing = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(readLastEntry(throwing)).toEqual({});
    expect(() =>
      rememberEntry(throwing, {
        accountId: 'a',
        type: TransactionType.EXPENSE,
      })
    ).not.toThrow();
  });
});
