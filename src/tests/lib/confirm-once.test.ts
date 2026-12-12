import { confirmOnce } from '@/lib/confirm-once';
import { describe, expect, it, vi } from 'vitest';

describe('confirmOnce', () => {
  it('lets the first confirm through and drops the rest', () => {
    const remove = vi.fn();
    const confirm = confirmOnce();
    // Two taps on Remove while the question closes (issue 214).
    confirm.run(remove);
    confirm.run(remove);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(confirm.done()).toBe(true);
  });

  it('lets one more through after a reset', () => {
    const remove = vi.fn();
    const confirm = confirmOnce();
    confirm.run(remove);
    confirm.reset();
    expect(confirm.done()).toBe(false);
    confirm.run(remove);
    confirm.run(remove);
    expect(remove).toHaveBeenCalledTimes(2);
  });
});
