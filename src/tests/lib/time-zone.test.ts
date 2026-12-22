import {
  addDays,
  dayLabel,
  dayRange,
  isCalendarDay,
  localDay,
  readCookie,
  resolveTimeZone,
  sameDayLastMonth,
  timeZoneCookie,
  wallTime,
  weekRange,
  weekStart,
  zonedInstant,
  zonedMonth,
} from '@/lib/time-zone';
import { describe, expect, it } from 'vitest';

describe('resolveTimeZone', () => {
  it('keeps a real zone and falls back to UTC otherwise', () => {
    expect(resolveTimeZone('Europe/Berlin')).toBe('Europe/Berlin');
    expect(resolveTimeZone('Mars/Base')).toBe('UTC');
    expect(resolveTimeZone('')).toBe('UTC');
    expect(resolveTimeZone(undefined)).toBe('UTC');
    expect(resolveTimeZone(null)).toBe('UTC');
  });
});

describe('the time zone cookie', () => {
  it('writes and reads the cookie', () => {
    expect(timeZoneCookie('Europe/Berlin')).toBe(
      'tz=Europe/Berlin; path=/; max-age=31536000; samesite=lax'
    );
    expect(readCookie('a=1; tz=Europe/Berlin; b=2', 'tz')).toBe(
      'Europe/Berlin'
    );
    expect(readCookie('xtz=1', 'tz')).toBeUndefined();
    expect(readCookie('', 'tz')).toBeUndefined();
  });
});

describe('zonedMonth', () => {
  it("takes the month from the phone's zone, not UTC", () => {
    const now = new Date('2026-11-30T23:30:00.000Z'); // 00:30 on 1 Dec in Berlin
    expect(zonedMonth(now, 'Europe/Berlin')).toEqual({
      from: new Date('2026-11-30T23:00:00.000Z'),
      to: new Date('2026-12-31T22:59:59.999Z'),
      label: 'December',
    });
    expect(zonedMonth(now, 'UTC').label).toBe('November');
  });

  it('follows a clock change inside the month', () => {
    const now = new Date('2026-12-01T03:00:00.000Z'); // 22:00 on 30 Nov in New York
    expect(zonedMonth(now, 'America/New_York')).toEqual({
      from: new Date('2026-11-01T04:00:00.000Z'),
      to: new Date('2026-12-01T04:59:59.999Z'),
      label: 'November',
    });
  });
});

describe('sameDayLastMonth', () => {
  it('compares with last month up to the same day, in the zone', () => {
    expect(
      sameDayLastMonth(new Date('2026-11-30T23:30:00.000Z'), 'Europe/Berlin')
    ).toEqual({
      from: new Date('2026-10-31T23:00:00.000Z'),
      to: new Date('2026-11-01T22:59:59.999Z'),
      label: 'November',
    });
  });

  it("clamps the day to last month's length and crosses the year", () => {
    expect(
      sameDayLastMonth(new Date('2026-03-31T10:00:00.000Z'), 'UTC')
    ).toEqual({
      from: new Date('2026-02-01T00:00:00.000Z'),
      to: new Date('2026-02-28T23:59:59.999Z'),
      label: 'February',
    });
    expect(
      sameDayLastMonth(new Date('2027-01-15T12:00:00.000Z'), 'UTC')
    ).toEqual({
      from: new Date('2026-12-01T00:00:00.000Z'),
      to: new Date('2026-12-15T23:59:59.999Z'),
      label: 'December',
    });
  });
});

describe('localDay', () => {
  it('names the calendar day in the zone', () => {
    const late = new Date('2026-11-30T23:30:00.000Z'); // 00:30 on 1 Dec in Berlin
    expect(localDay(late, 'Europe/Berlin')).toBe('2026-12-01');
    expect(localDay(late, 'UTC')).toBe('2026-11-30');
    expect(localDay(new Date('2026-01-05T00:00:00.000Z'), 'UTC')).toBe(
      '2026-01-05'
    );
  });
});

describe('dayLabel', () => {
  it("names the zone's calendar day as 14 Dec 2026", () => {
    expect(dayLabel(new Date('2026-12-14T10:00:00Z'), 'UTC')).toBe(
      '14 Dec 2026'
    );
    // 23:30 UTC on 30 September is already 1 October in Berlin, and
    // September stays three letters (en-GB says "Sept").
    const late = new Date('2026-09-30T23:30:00Z');
    expect(dayLabel(late, 'UTC')).toBe('30 Sep 2026');
    expect(dayLabel(late, 'Europe/Berlin')).toBe('1 Oct 2026');
  });
});

describe('dayRange', () => {
  it("spans the day's first to last millisecond in the zone", () => {
    expect(dayRange('2026-12-01', 'Europe/Berlin')).toEqual({
      from: new Date('2026-11-30T23:00:00.000Z'),
      to: new Date('2026-12-01T22:59:59.999Z'),
    });
  });

  it('is 25 hours long on the day the clocks go back', () => {
    expect(dayRange('2026-10-25', 'Europe/Berlin')).toEqual({
      from: new Date('2026-10-24T22:00:00.000Z'),
      to: new Date('2026-10-25T22:59:59.999Z'),
    });
  });

  // The clock jumps from 23:59:59 to 01:00 on these days, so midnight
  // never happens: the day starts at 01:00 (found 2026-12-06 by walking
  // each zone's 2026 in 15-minute steps).
  it.each([
    ['America/Havana', '2026-03-08', '2026-03-08T05:00:00.000Z'],
    ['America/Santiago', '2026-09-06', '2026-09-06T04:00:00.000Z'],
    ['Atlantic/Azores', '2026-03-29', '2026-03-29T01:00:00.000Z'],
  ])(
    'starts at the first real instant where %s skips midnight',
    (zone, day, first) => {
      const { from } = dayRange(day, zone);
      expect(from).toEqual(new Date(first));
      expect(localDay(from, zone)).toBe(day);
      expect(localDay(new Date(from.getTime() - 1), zone)).not.toBe(day);
    }
  );

  it('ends the day before a skipped midnight just before the jump', () => {
    expect(dayRange('2026-03-07', 'America/Havana').to).toEqual(
      new Date('2026-03-08T04:59:59.999Z')
    );
  });
});

describe('weeks', () => {
  it('starts a week on its Monday', () => {
    expect(weekStart('2026-12-06')).toBe('2026-11-30'); // a Sunday
    expect(weekStart('2026-12-07')).toBe('2026-12-07'); // a Monday
    expect(weekStart('2026-12-03')).toBe('2026-11-30');
    expect(weekStart('2027-01-01')).toBe('2026-12-28'); // across a year
  });

  it('moves by calendar days across months and years', () => {
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07');
    expect(addDays('2026-12-28', 7)).toBe('2027-01-04');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it("spans Monday's first to Sunday's last instant across a clock change", () => {
    // Berlin goes to summer time on Sunday 2026-03-29.
    expect(weekRange('2026-03-23', 'Europe/Berlin')).toEqual({
      from: new Date('2026-03-22T23:00:00.000Z'),
      to: new Date('2026-03-29T21:59:59.999Z'),
    });
    expect(weekRange('2026-11-30', 'UTC')).toEqual({
      from: new Date('2026-11-30T00:00:00.000Z'),
      to: new Date('2026-12-06T23:59:59.999Z'),
    });
  });

  it('accepts only real calendar days', () => {
    expect(isCalendarDay('2026-12-07')).toBe(true);
    expect(isCalendarDay('2028-02-29')).toBe(true);
    expect(isCalendarDay('2026-02-29')).toBe(false);
    expect(isCalendarDay('2026-13-01')).toBe(false);
    expect(isCalendarDay('2026-12-7')).toBe(false);
    expect(isCalendarDay('2026-12-07T00:00')).toBe(false);
    expect(isCalendarDay("2026-12-07' OR 1=1")).toBe(false);
    expect(isCalendarDay('0000-01-01')).toBe(false);
    expect(isCalendarDay('0050-06-01')).toBe(false);
    expect(isCalendarDay('1970-01-01')).toBe(true);
  });
});

describe('wallTime', () => {
  it("reads the clock in the phone's zone", () => {
    const instant = new Date('2026-12-12T23:30:00.000Z');
    expect(wallTime(instant, 'Europe/Warsaw')).toBe('00:30');
    expect(wallTime(instant, 'UTC')).toBe('23:30');
    expect(wallTime(instant, 'America/New_York')).toBe('18:30');
  });
});

describe('zonedInstant', () => {
  it('finds the instant of a wall time in a zone', () => {
    const day = { year: 2026, month: 11, day: 12 };
    expect(zonedInstant(day, 0, 30, 'Europe/Warsaw').toISOString()).toBe(
      '2026-12-11T23:30:00.000Z'
    );
    expect(zonedInstant(day, 18, 30, 'America/New_York').toISOString()).toBe(
      '2026-12-12T23:30:00.000Z'
    );
  });

  it('moves a skipped wall time forward, to after the jump', () => {
    // Havana skips midnight on 2026-03-08: 23:59:59 is followed by 01:00.
    const havana = { year: 2026, month: 2, day: 8 };
    expect(zonedInstant(havana, 0, 0, 'America/Havana').toISOString()).toBe(
      '2026-03-08T05:00:00.000Z'
    );
    // New York skips 02:00-03:00 the same day.
    const newYork = { year: 2026, month: 2, day: 8 };
    expect(zonedInstant(newYork, 2, 30, 'America/New_York').toISOString()).toBe(
      '2026-03-08T07:30:00.000Z'
    );
  });

  it('uses the offset of that day across a clock change', () => {
    // Warsaw moves to summer time at 02:00 on 2026-03-29.
    const day = { year: 2026, month: 2, day: 29 };
    expect(zonedInstant(day, 1, 0, 'Europe/Warsaw').toISOString()).toBe(
      '2026-03-29T00:00:00.000Z'
    );
    expect(zonedInstant(day, 12, 0, 'Europe/Warsaw').toISOString()).toBe(
      '2026-03-29T10:00:00.000Z'
    );
  });
});
