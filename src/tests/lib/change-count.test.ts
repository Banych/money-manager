import { beforeEach, describe, expect, it, vi } from 'vitest';

type ChangeCount = typeof import('@/lib/change-count');

// The count is module state: each test gets a fresh copy.
let mod: ChangeCount;
beforeEach(async () => {
  vi.resetModules();
  mod = await import('@/lib/change-count');
});

describe('countSavedChanges', () => {
  it('adds to the count, one by default', () => {
    expect(mod.savedChangeCount()).toBe(0);
    mod.countSavedChanges();
    mod.countSavedChanges(3);
    expect(mod.savedChangeCount()).toBe(4);
  });

  // An offline-queue run that sent nothing (empty, or every change
  // refused) saved nothing: no page should render again for it.
  it('counts nothing and tells no one for 0', () => {
    const listener = vi.fn();
    mod.onSavedChange(listener);
    mod.countSavedChanges(0);
    expect(mod.savedChangeCount()).toBe(0);
    expect(listener).not.toHaveBeenCalled();
  });

  it('tells each listener once per call, until it unsubscribes', () => {
    const first = vi.fn();
    const second = vi.fn();
    const stop = mod.onSavedChange(first);
    mod.onSavedChange(second);
    mod.countSavedChanges(2);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(1);
    stop();
    mod.countSavedChanges();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).toHaveBeenCalledTimes(2);
  });
});
