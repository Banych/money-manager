import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TransactionType } from '@/generated/prisma';
import {
  AMOUNT_FORMAT_MESSAGE,
  createTransactionValidator,
  editTransactionValidator,
} from '@/lib/validators/transaction.validator';

const now = new Date('2026-11-11T12:00:00.000Z');

const validTransaction = {
  amount: 12.5,
  description: 'Groceries',
  type: TransactionType.EXPENSE,
  category: 'Food',
  date: '2026-11-11T11:59:00.000Z',
  accountId: 'account-1',
};

const transactionId = 'clh3am8ar0000qzrmn7q1d2k5';

beforeEach(() => {
  vi.useFakeTimers({ now });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('createTransactionValidator', () => {
  it('accepts a valid transaction', () => {
    expect(createTransactionValidator.parse(validTransaction)).toEqual(
      validTransaction
    );
  });

  it.each([
    [0, 'Amount must be greater than zero'],
    [-1, 'Amount must be greater than zero'],
    [1_000_000.01, 'Amount cannot exceed 1,000,000'],
  ])('rejects the amount %s', (amount, message) => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      amount,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(message);
  });

  it('keeps a clientId of up to 64 characters', () => {
    const clientId = 'c'.repeat(64);
    expect(
      createTransactionValidator.parse({ ...validTransaction, clientId })
        .clientId
    ).toBe(clientId);
  });

  it.each([
    ['empty', ''],
    ['65 characters', 'c'.repeat(65)],
  ])('rejects a clientId that is %s', (_label, clientId) => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      clientId,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      'Client id must be 1 to 64 characters'
    );
  });

  it('leaves clientId out when none is sent', () => {
    expect(
      createTransactionValidator.parse(validTransaction).clientId
    ).toBeUndefined();
  });

  it('accepts the maximum amount', () => {
    expect(
      createTransactionValidator.safeParse({
        ...validTransaction,
        amount: 1_000_000,
      }).success
    ).toBe(true);
  });

  it('rejects an amount sent as a string', () => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      amount: '12.50',
    });
    expect(result.error?.issues[0].message).toBe(AMOUNT_FORMAT_MESSAGE);
  });

  it('rejects a missing amount', () => {
    const { amount: _amount, ...withoutAmount } = validTransaction;
    const result = createTransactionValidator.safeParse(withoutAmount);
    expect(result.error?.issues[0].message).toBe('Amount is required');
  });

  it('turns an empty description and category into undefined', () => {
    const parsed = createTransactionValidator.parse({
      ...validTransaction,
      description: '',
      category: '',
    });
    expect(parsed.description).toBeUndefined();
    expect(parsed.category).toBeUndefined();
  });

  it('rejects a date that cannot be parsed', () => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      date: 'yesterday',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      'Date must be an ISO date-time with a timezone'
    );
  });

  // The old form format: read in the server's timezone, a UTC-5 user's
  // "now" was saved five hours early.
  it.each(['2026-11-11 07:00', '2026-11-11T07:00:00'])(
    'rejects a date without a timezone (%s)',
    (date) => {
      const result = createTransactionValidator.safeParse({
        ...validTransaction,
        date,
      });
      expect(result.success).toBe(false);
      expect(result.error?.issues[0].message).toBe(
        'Date must be an ISO date-time with a timezone'
      );
    }
  );

  // The form sends the device's local "now" as an ISO string with an offset;
  // the server (UTC on Vercel) must read it as the same instant.
  it.each([
    ['UTC+2', '2026-11-11T14:00:00.000+02:00'],
    ['UTC-5', '2026-11-11T07:00:00.000-05:00'],
    ['UTC (toISOString)', '2026-11-11T12:00:00.000Z'],
  ])('accepts "now" sent from %s', (_zone, date) => {
    expect(
      createTransactionValidator.safeParse({ ...validTransaction, date })
        .success
    ).toBe(true);
  });

  it('accepts a device clock up to 5 minutes ahead of the server', () => {
    expect(
      createTransactionValidator.safeParse({
        ...validTransaction,
        date: '2026-11-11T14:05:00.000+02:00',
      }).success
    ).toBe(true);
  });

  it('rejects a date more than 5 minutes after the server time', () => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      date: '2026-11-11T12:05:01.000Z',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      'Date cannot be in the future'
    );
  });

  it('rejects an unknown transaction type', () => {
    expect(
      createTransactionValidator.safeParse({
        ...validTransaction,
        type: 'TRANSFER',
      }).success
    ).toBe(false);
  });

  it('rejects an empty account id', () => {
    const result = createTransactionValidator.safeParse({
      ...validTransaction,
      accountId: '',
    });
    expect(result.error?.issues[0].message).toBe('Account ID is required');
  });
});

describe('editTransactionValidator', () => {
  it('accepts an id alone', () => {
    expect(editTransactionValidator.parse({ id: transactionId })).toStrictEqual(
      {
        id: transactionId,
      }
    );
  });

  it('rejects an id that is not a cuid', () => {
    const result = editTransactionValidator.safeParse({ id: 'tx-1' });
    expect(result.error?.issues[0].message).toBe(
      'Invalid transaction ID format'
    );
  });

  it.each([0, 1_000_000.01])('rejects the amount %s', (amount) => {
    expect(
      editTransactionValidator.safeParse({ id: transactionId, amount }).success
    ).toBe(false);
  });

  it('turns an empty description and category into null, to clear them', () => {
    const parsed = editTransactionValidator.parse({
      id: transactionId,
      description: '',
      category: '',
    });
    expect(parsed.description).toBeNull();
    expect(parsed.category).toBeNull();
  });

  it('accepts null to clear the description and category', () => {
    const parsed = editTransactionValidator.parse({
      id: transactionId,
      description: null,
      category: null,
    });
    expect(parsed.description).toBeNull();
    expect(parsed.category).toBeNull();
  });

  it('leaves a missing description and category undefined, to keep them', () => {
    const parsed = editTransactionValidator.parse({ id: transactionId });
    expect(parsed.description).toBeUndefined();
    expect(parsed.category).toBeUndefined();
  });

  it('accepts an account id to move the transaction', () => {
    expect(
      editTransactionValidator.parse({ id: transactionId, accountId: 'acc-2' })
        .accountId
    ).toBe('acc-2');
  });

  it('rejects an empty account id', () => {
    expect(
      editTransactionValidator.safeParse({ id: transactionId, accountId: '' })
        .success
    ).toBe(false);
  });

  it('accepts a device clock up to 5 minutes ahead of the server', () => {
    expect(
      editTransactionValidator.safeParse({
        id: transactionId,
        date: '2026-11-11T14:05:00.000+02:00',
      }).success
    ).toBe(true);
  });

  it('rejects a date more than 5 minutes after the server time', () => {
    const result = editTransactionValidator.safeParse({
      id: transactionId,
      date: '2026-11-11T12:05:01.000Z',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toBe(
      'Date cannot be in the future'
    );
  });

  it('rejects a date that cannot be parsed', () => {
    expect(
      editTransactionValidator.safeParse({ id: transactionId, date: 'soon' })
        .success
    ).toBe(false);
  });

  it('rejects a date without a timezone', () => {
    expect(
      editTransactionValidator.safeParse({
        id: transactionId,
        date: '2026-11-11 07:00',
      }).success
    ).toBe(false);
  });

  it('accepts a date with an offset', () => {
    expect(
      editTransactionValidator.safeParse({
        id: transactionId,
        date: '2026-11-11T07:00:00.000-05:00',
      }).success
    ).toBe(true);
  });
});

describe('amount below a cent', () => {
  it('rejects 0.004 on create and on edit', () => {
    const created = createTransactionValidator.safeParse({
      ...validTransaction,
      amount: 0.004,
    });
    expect(created.error?.issues[0].message).toBe(
      'Amount must be at least 0.01'
    );
    const edited = editTransactionValidator.safeParse({
      id: 'clh3am8ar0000qzrmn7q1d2k5',
      amount: 0.004,
    });
    expect(edited.error?.issues[0].message).toBe(
      'Amount must be at least 0.01'
    );
  });

  it('accepts 0.01', () => {
    expect(
      createTransactionValidator.safeParse({
        ...validTransaction,
        amount: 0.01,
      }).success
    ).toBe(true);
  });
});
