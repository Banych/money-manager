import { parseTimeInput, withDay, withTime } from '@/lib/date-time-pick';
import { describe, expect, it } from 'vitest';

const WARSAW = 'Europe/Warsaw';
// 2026-12-12 12:00 in Warsaw (UTC+1).
const noon = new Date('2026-12-12T11:00:00.000Z');

describe('parseTimeInput', () => {
  it('reads what a time input gives, with or without seconds', () => {
    expect(parseTimeInput('09:05')).toEqual({ hour: 9, minute: 5 });
    expect(parseTimeInput('23:59:30')).toEqual({ hour: 23, minute: 59 });
  });

  it('refuses an empty or impossible time', () => {
    expect(parseTimeInput('')).toBeNull();
    expect(parseTimeInput('24:00')).toBeNull();
    expect(parseTimeInput('12:60')).toBeNull();
    expect(parseTimeInput('9:05')).toBeNull();
  });
});

describe('withTime', () => {
  it("sets the time on the same day in the phone's zone", () => {
    expect(withTime(noon, '16:45', WARSAW)?.toISOString()).toBe(
      '2026-12-12T15:45:00.000Z'
    );
  });

  it('keeps the day when the new time is past UTC midnight', () => {
    // 00:30 in Warsaw is still the 12th there, 23:30 on the 11th in UTC.
    expect(withTime(noon, '00:30', WARSAW)?.toISOString()).toBe(
      '2026-12-11T23:30:00.000Z'
    );
  });

  it('drops the seconds the old value carried', () => {
    const withSeconds = new Date('2026-12-12T11:00:42.123Z');
    expect(withTime(withSeconds, '12:00', WARSAW)?.toISOString()).toBe(
      '2026-12-12T11:00:00.000Z'
    );
  });

  it('uses the summer offset on a summer day', () => {
    const july = new Date('2026-07-01T10:00:00.000Z');
    expect(withTime(july, '08:00', WARSAW)?.toISOString()).toBe(
      '2026-07-01T06:00:00.000Z'
    );
  });

  it('refuses a time outside the limits', () => {
    const maxDate = new Date('2026-12-12T13:00:00.000Z'); // 14:00 there
    expect(withTime(noon, '14:30', WARSAW, { maxDate })).toBeNull();
    expect(withTime(noon, '14:00', WARSAW, { maxDate })?.toISOString()).toBe(
      '2026-12-12T13:00:00.000Z'
    );
    const minDate = new Date('2026-12-12T09:00:00.000Z'); // 10:00 there
    expect(withTime(noon, '09:59', WARSAW, { minDate })).toBeNull();
  });

  it('refuses an empty time, as when the field is cleared', () => {
    expect(withTime(noon, '', WARSAW)).toBeNull();
  });
});

describe('withDay', () => {
  // The calendar hands over the picked day as local midnight.
  const picked = new Date(2026, 11, 3);

  it('moves to the picked day and keeps the time', () => {
    expect(withDay(picked, noon, WARSAW).toISOString()).toBe(
      '2026-12-03T11:00:00.000Z'
    );
  });

  it('keeps the pick within the limits', () => {
    // From 2026-12-01 10:00 with To 2026-12-05 08:00 (Warsaw): picking the
    // 5th for From would put it after To; it stops at To.
    const from = new Date('2026-12-01T09:00:00.000Z');
    const maxDate = new Date('2026-12-05T07:00:00.000Z');
    expect(
      withDay(new Date(2026, 11, 5), from, WARSAW, { maxDate }).toISOString()
    ).toBe('2026-12-05T07:00:00.000Z');
    // And the other way round for To.
    const to = new Date('2026-12-05T07:00:00.000Z');
    const minDate = new Date('2026-12-01T09:00:00.000Z');
    expect(
      withDay(new Date(2026, 11, 1), to, WARSAW, { minDate }).toISOString()
    ).toBe('2026-12-01T09:00:00.000Z');
  });

  it('starts the day at midnight when there is no time yet', () => {
    expect(withDay(picked, undefined, WARSAW).toISOString()).toBe(
      '2026-12-02T23:00:00.000Z'
    );
  });
});
