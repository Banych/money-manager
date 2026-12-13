import { describe, expect, it } from 'vitest';

import {
  checkResultText,
  checkStatus,
  missingEntryPrefill,
  parseBankFigure,
  type CheckSummary,
} from '@/lib/accounts/balance-check';

const zone = 'Europe/Lisbon';
const now = new Date('2026-12-09T10:00:00Z');

const check = (over: Partial<CheckSummary> = {}): CheckSummary => ({
  checkedAt: '2026-12-09T09:00:00Z',
  bankBalance: 549.27,
  appBalance: 549.27,
  difference: 0,
  currency: 'EUR',
  by: 'Vlad',
  ...over,
});

describe('checkStatus', () => {
  it('does not flag an account never checked', () => {
    expect(checkStatus(null, now, zone)).toEqual({
      label: 'Not checked yet',
      flagged: false,
    });
  });

  it('says a match today, yesterday and days ago, unflagged', () => {
    expect(checkStatus(check(), now, zone)).toEqual({
      label: 'Matched today',
      flagged: false,
    });
    expect(
      checkStatus(check({ checkedAt: '2026-12-08T12:00:00Z' }), now, zone).label
    ).toBe('Matched yesterday');
    expect(
      checkStatus(check({ checkedAt: '2026-12-07T12:00:00Z' }), now, zone).label
    ).toBe('Matched 2 days ago');
  });

  it('flags a match more than 7 days old, not one 7 days old', () => {
    // 2 Dec 23:30 in Lisbon is 7 calendar days before 9 Dec there.
    expect(
      checkStatus(check({ checkedAt: '2026-12-02T23:30:00Z' }), now, zone)
    ).toEqual({ label: 'Matched 7 days ago', flagged: false });
    expect(
      checkStatus(check({ checkedAt: '2026-12-01T23:30:00Z' }), now, zone)
    ).toEqual({ label: 'Not checked for 8 days', flagged: true });
  });

  it('flags a mismatch with its gap and the day of the check', () => {
    expect(
      checkStatus(
        check({
          checkedAt: '2026-12-03T12:00:00Z',
          appBalance: 546.07,
          difference: 3.2,
        }),
        now,
        zone
      )
    ).toEqual({ label: 'Off by €3.20 (3 Dec)', flagged: true });
  });

  it("formats in the check's currency", () => {
    expect(
      checkStatus(check({ currency: 'PLN', difference: -3.2 }), now, zone).label
    ).toBe('Off by PLN 3.20 (today)');
  });
});

describe('missingEntryPrefill', () => {
  it('is income when the bank shows more', () => {
    expect(missingEntryPrefill({ difference: 3.2 })).toEqual({
      type: 'INCOME',
      amount: 3.2,
    });
  });

  it('is an expense when the bank shows less', () => {
    expect(missingEntryPrefill({ difference: -12.5 })).toEqual({
      type: 'EXPENSE',
      amount: 12.5,
    });
  });

  it('is nothing on a match', () => {
    expect(missingEntryPrefill({ difference: 0 })).toBeNull();
  });
});

describe('parseBankFigure', () => {
  it.each([
    ['-45,10', -45.1],
    ['−45.10', -45.1],
    ['549.27', 549.27],
    [' 549,27 ', 549.27],
    ['0', 0],
    ['-0', 0],
  ])('reads %s as %s', (text, value) => {
    expect(parseBankFigure(text)).toBe(value);
  });

  it.each(['', '-', '1.234,56', '12.345', 'abc', '--4'])(
    'refuses %j',
    (text) => {
      expect(parseBankFigure(text)).toBeUndefined();
    }
  );
});

describe('checkResultText', () => {
  it('says a match was saved', () => {
    expect(checkResultText(check())).toBe('Matches. Saved.');
  });

  it('says how much less or more the app shows', () => {
    expect(
      checkResultText(check({ appBalance: 546.07, difference: 3.2 }))
    ).toBe('The app shows €546.07, €3.20 less than the bank.');
    expect(
      checkResultText(check({ appBalance: 552.47, difference: -3.2 }))
    ).toBe('The app shows €552.47, €3.20 more than the bank.');
  });
});
