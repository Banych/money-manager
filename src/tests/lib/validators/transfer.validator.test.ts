import { describe, expect, it } from 'vitest';
import {
  createTransferValidator,
  editTransferValidator,
} from '@/lib/validators/transfer.validator';

const valid = {
  fromAccountId: 'a1',
  toAccountId: 'b2',
  amount: 100,
  date: '2026-12-05T10:00:00.000Z',
};

const messages = (result: { error?: { issues: { message: string }[] } }) =>
  result.error?.issues.map((issue) => issue.message) ?? [];

describe('createTransferValidator', () => {
  it('parses a valid body, an empty note as none', () => {
    expect(
      createTransferValidator.parse({ ...valid, description: '' })
    ).toEqual({ ...valid, description: undefined });
  });

  it('refuses the same account on both sides', () => {
    expect(
      messages(
        createTransferValidator.safeParse({ ...valid, toAccountId: 'a1' })
      )
    ).toContain('Pick two different accounts');
  });

  it("refuses an amount as the entry form's validator does", () => {
    expect(
      messages(createTransferValidator.safeParse({ ...valid, amount: 0 }))
    ).toContain('Amount must be greater than zero');
    expect(
      messages(
        createTransferValidator.safeParse({ ...valid, receivedAmount: 0 })
      )
    ).toContain('Amount must be greater than zero');
    expect(
      messages(
        createTransferValidator.safeParse({ ...valid, amount: undefined })
      )
    ).toContain('Amount is required');
  });

  it('refuses a future date and a note past 200 characters', () => {
    expect(
      createTransferValidator.safeParse({
        ...valid,
        date: '2999-01-01T00:00:00.000Z',
      }).success
    ).toBe(false);
    expect(
      createTransferValidator.safeParse({
        ...valid,
        description: 'x'.repeat(201),
      }).success
    ).toBe(false);
  });
});

describe('createTransferValidator, clientId', () => {
  it('takes an id of 1 to 64 characters, or none', () => {
    for (const clientId of ['x', 'x'.repeat(64)]) {
      expect(
        createTransferValidator.parse({ ...valid, clientId }).clientId
      ).toBe(clientId);
    }
    expect(createTransferValidator.parse(valid).clientId).toBeUndefined();
  });

  it('refuses an empty id and one past 64 characters', () => {
    for (const clientId of ['', 'x'.repeat(65)]) {
      expect(
        messages(createTransferValidator.safeParse({ ...valid, clientId }))
      ).toEqual(['Client id must be 1 to 64 characters']);
    }
  });
});

describe('editTransferValidator', () => {
  it('takes any field, and clears the note with an empty string or null', () => {
    expect(editTransferValidator.parse({})).toEqual({});
    expect(editTransferValidator.parse({ description: '' })).toEqual({
      description: null,
    });
    expect(editTransferValidator.parse({ description: null })).toEqual({
      description: null,
    });
    expect(editTransferValidator.parse({ amount: 50 })).toEqual({ amount: 50 });
  });

  it('refuses a zero amount', () => {
    expect(editTransferValidator.safeParse({ amount: 0 }).success).toBe(false);
  });
});
