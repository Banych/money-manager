import { TransactionType } from '@/generated/prisma';
import {
  amountInputText,
  categoryForType,
  parseEntryKind,
  receivedNeeded,
  transferAddedMessage,
  transferBody,
  transferTargets,
  parseEditAmountInput,
  LAST_ENTRY_KEY,
  parseAmountInput,
  parseAmountParam,
  pickDefaultAccountId,
  readLastEntry,
  rememberEntry,
  transactionAddedMessage,
  ENTRY_NOT_KEPT_MESSAGE,
  ENTRY_SIGNED_OUT_MESSAGE,
  entryClientId,
  entryQueuedMessage,
  entrySubmitLabel,
  isRepeatTap,
} from '@/lib/transaction-entry';
import { editTransactionValidator } from '@/lib/validators/transaction.validator';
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

  it('clears an expense category when the edit form switches to income', () => {
    // The edit form runs this on a type change; before, the old category
    // was saved while the select showed it blank.
    expect(categoryForType(TransactionType.INCOME, 'Food & Groceries')).toBe(
      ''
    );
    expect(categoryForType(TransactionType.EXPENSE, 'Salary')).toBe('');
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

describe('amountInputText', () => {
  it('starts the edit form with two decimals', () => {
    expect(amountInputText(12.3)).toBe('12.30');
    expect(amountInputText(7)).toBe('7.00');
    expect(amountInputText(0.05)).toBe('0.05');
  });

  it('reads back as the same amount', () => {
    for (const amount of [12.3, 7, 0.05, 999999.99]) {
      expect(parseAmountInput(amountInputText(amount))).toBe(amount);
    }
  });
});

describe('parseEditAmountInput', () => {
  const id = 'tx-1';

  it('refuses an empty field instead of keeping the old amount', () => {
    expect(parseEditAmountInput('')).toBeNaN();
    expect(
      editTransactionValidator.safeParse({
        id,
        amount: parseEditAmountInput(''),
      }).success
    ).toBe(false);
  });

  it('takes a decimal comma and refuses a third decimal', () => {
    expect(parseEditAmountInput('12,50')).toBe(12.5);
    expect(
      editTransactionValidator.safeParse({
        id,
        amount: parseEditAmountInput('12.345'),
      }).success
    ).toBe(false);
  });
});

describe('transactionAddedMessage', () => {
  it('leaves the amount out when the currency is unknown', () => {
    expect(transactionAddedMessage(TransactionType.EXPENSE, 5)).toBe(
      'Expense added.'
    );
  });

  it("uses the account's currency, not EUR", () => {
    expect(transactionAddedMessage(TransactionType.EXPENSE, 5, 'USD')).toBe(
      'Expense of $5.00 added.'
    );
    expect(transactionAddedMessage(TransactionType.INCOME, 1234.5, 'EUR')).toBe(
      'Income of €1,234.50 added.'
    );
  });
});

describe('parseAmountParam', () => {
  it.each([
    ['3.2', 3.2],
    ['3.20', 3.2],
    ['12', 12],
  ])('reads %s as %s', (value, amount) => {
    expect(parseAmountParam(value)).toBe(amount);
  });

  it.each([undefined, '', '3.205', '-1', '0', '0.00', '1,5', 'abc', '1e3'])(
    'refuses %j',
    (value) => {
      expect(parseAmountParam(value)).toBeUndefined();
    }
  );
});

describe('recording a transfer', () => {
  const eur = { id: 'a', name: 'Bank', currency: 'EUR' };
  const savings = { id: 'b', name: 'Savings', currency: 'EUR' };
  const pln = { id: 'c', name: 'Zloty', currency: 'PLN' };
  const accounts = [eur, savings, pln];

  it('says what moved where', () => {
    expect(transferAddedMessage(100, 'EUR', 'Savings')).toBe(
      'Moved €100.00 to Savings.'
    );
  });

  it('asks for the amount received only across currencies', () => {
    expect(receivedNeeded(eur, pln)).toBe(true);
    expect(receivedNeeded(eur, savings)).toBe(false);
    expect(receivedNeeded(eur, undefined)).toBe(false);
  });

  it('reads the kind from the URL, Transfer included', () => {
    expect(parseEntryKind('TRANSFER')).toBe('TRANSFER');
    expect(parseEntryKind('INCOME')).toBe(TransactionType.INCOME);
    expect(parseEntryKind('junk')).toBeUndefined();
    expect(parseEntryKind(undefined)).toBeUndefined();
  });

  it('offers every account but the one the money leaves', () => {
    expect(transferTargets(accounts, 'a').map((a) => a.id)).toEqual(['b', 'c']);
    expect(transferTargets(accounts, '')).toHaveLength(3);
  });

  describe('transferBody', () => {
    const draft = {
      fromAccountId: 'a',
      toAccountId: 'b',
      amount: '12,50',
      received: '',
      date: '2026-12-07T10:00:00.000Z',
      note: ' Rent ',
    };

    it('builds the request in one currency', () => {
      expect(transferBody(draft, accounts)).toEqual({
        body: {
          fromAccountId: 'a',
          toAccountId: 'b',
          amount: 12.5,
          date: '2026-12-07T10:00:00.000Z',
          description: 'Rent',
        },
      });
    });

    it('adds the amount received across currencies', () => {
      expect(
        transferBody(
          { ...draft, toAccountId: 'c', received: '54.10', note: '' },
          accounts
        ).body
      ).toEqual({
        fromAccountId: 'a',
        toAccountId: 'c',
        amount: 12.5,
        receivedAmount: 54.1,
        date: '2026-12-07T10:00:00.000Z',
      });
    });

    it('says what is missing', () => {
      expect(
        transferBody({ ...draft, fromAccountId: '' }, accounts).error
      ).toBe('Pick the account the money leaves');
      expect(transferBody({ ...draft, toAccountId: '' }, accounts).error).toBe(
        'Pick the account the money goes to'
      );
      expect(transferBody({ ...draft, toAccountId: 'a' }, accounts).error).toBe(
        'Pick two different accounts'
      );
      expect(transferBody({ ...draft, amount: '' }, accounts).error).toBe(
        'Enter the amount, like 12.50'
      );
      expect(
        transferBody({ ...draft, toAccountId: 'c', received: '' }, accounts)
          .error
      ).toBe('Enter the amount received in PLN, like 12.50');
    });
  });
});

describe('entryQueuedMessage', () => {
  it('says the entry waits on this phone', () => {
    expect(entryQueuedMessage(TransactionType.EXPENSE)).toBe(
      'No signal: the expense is kept on this phone and sent when the signal is back.'
    );
    expect(entryQueuedMessage(TransactionType.INCOME)).toBe(
      'No signal: the income is kept on this phone and sent when the signal is back.'
    );
  });

  it('has a message for an entry the browser cannot keep', () => {
    expect(ENTRY_NOT_KEPT_MESSAGE).toMatch(/cannot keep/);
  });

  it('has a message for an entry a sign-out dropped', () => {
    expect(ENTRY_SIGNED_OUT_MESSAGE).toBe(
      'You signed out before this entry was sent, so it was not kept.'
    );
  });
});

describe('entryClientId', () => {
  const makeId = () => 'new-id';

  it('makes a fresh id for a first send', () => {
    expect(entryClientId(null, 'v1', makeId)).toEqual({
      id: 'new-id',
      valuesKey: 'v1',
    });
  });

  it('reuses the id for a resubmit of the same values', () => {
    expect(entryClientId({ id: 'old', valuesKey: 'v1' }, 'v1', makeId)).toEqual(
      { id: 'old', valuesKey: 'v1' }
    );
  });

  it('makes a fresh id once any value changed', () => {
    expect(entryClientId({ id: 'old', valuesKey: 'v1' }, 'v2', makeId)).toEqual(
      { id: 'new-id', valuesKey: 'v2' }
    );
  });
});

describe('isRepeatTap', () => {
  const last = { valuesKey: 'v1', at: 1_000 };

  it('drops the same values within a moment of the entry just done', () => {
    expect(isRepeatTap(last, 'v1', 1_500)).toBe(true);
  });

  it('takes the same values again once the moment has passed', () => {
    expect(isRepeatTap(last, 'v1', 3_001)).toBe(false);
  });

  it('takes other values at once, and anything with no entry done yet', () => {
    expect(isRepeatTap(last, 'v2', 1_100)).toBe(false);
    expect(isRepeatTap(null, 'v1', 1_100)).toBe(false);
  });
});

describe('entrySubmitLabel', () => {
  it('says what the button saves, in sentence case', () => {
    expect(entrySubmitLabel(TransactionType.EXPENSE)).toBe('Save expense');
    expect(entrySubmitLabel(TransactionType.INCOME)).toBe('Save income');
  });
});
