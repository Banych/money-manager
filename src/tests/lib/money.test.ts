import { describe, expect, it } from 'vitest';

import { Prisma } from '@/generated/prisma';
import { moneyToNumber, toJsonMoney, ZERO } from '@/lib/money';

const D = (value: string) => new Prisma.Decimal(value);

describe('moneyToNumber', () => {
  it.each([
    ['12.30', 12.3],
    ['-50.00', -50],
    ['0', 0],
    ['999999999999.99', 999999999999.99],
    ['-999999999999.99', -999999999999.99],
    ['0.125', 0.13],
  ])('converts %s to %s', (input, expected) => {
    expect(moneyToNumber(D(input))).toBe(expected);
  });
});

describe('ZERO', () => {
  it('is a Decimal zero', () => {
    expect(ZERO.isZero()).toBe(true);
  });
});

describe('toJsonMoney', () => {
  it('converts Decimal fields and keeps every other value', () => {
    const date = new Date('2026-12-01T10:00:00.000Z');
    const row = {
      id: 'a1',
      balance: D('100.50'),
      openingBalance: D('-3.10'),
      lastActivity: date,
      description: null,
      currency: 'EUR',
      count: 3,
    };

    const json = toJsonMoney(row);

    expect(json).toEqual({
      id: 'a1',
      balance: 100.5,
      openingBalance: -3.1,
      lastActivity: date,
      description: null,
      currency: 'EUR',
      count: 3,
    });
    expect(json.lastActivity).toBe(date);
  });

  it('converts Decimals in nested objects and arrays', () => {
    const json = toJsonMoney({
      data: [{ amount: D('12.30'), account: { balance: D('7') } }],
      total: 1,
    });
    expect(json).toEqual({
      data: [{ amount: 12.3, account: { balance: 7 } }],
      total: 1,
    });
  });

  it('serialises to JSON numbers, not strings', () => {
    expect(JSON.stringify(toJsonMoney({ amount: D('12.30') }))).toBe(
      '{"amount":12.3}'
    );
  });

  it('converts a bare Decimal', () => {
    expect(toJsonMoney(D('5.05'))).toBe(5.05);
  });
});
