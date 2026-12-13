import { isBusy, nextPendingCount } from '@/lib/pending';
import { describe, expect, it } from 'vitest';

describe('pending region count', () => {
  it('is busy while a tap is loading', () => {
    expect(isBusy(nextPendingCount(0, 1))).toBe(true);
  });

  it('settles when the tap lands', () => {
    expect(isBusy(nextPendingCount(nextPendingCount(0, 1), -1))).toBe(false);
  });

  it('stays busy while a second tap still loads', () => {
    const two = nextPendingCount(nextPendingCount(0, 1), 1);
    expect(isBusy(nextPendingCount(two, -1))).toBe(true);
  });

  it('never goes below zero, so a stray end cannot hide the next tap', () => {
    const afterStray = nextPendingCount(0, -1);
    expect(afterStray).toBe(0);
    expect(isBusy(nextPendingCount(afterStray, 1))).toBe(true);
  });
});
