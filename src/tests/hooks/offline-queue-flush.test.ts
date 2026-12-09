import { beforeEach, describe, expect, it, vi } from 'vitest';

const sync = vi.hoisted(() => ({
  flushQueue: vi.fn(),
  isFlushing: vi.fn(() => false),
}));
vi.mock('@/lib/shopping/offline-sync', () => sync);
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/lib/shopping/queue-store', () => ({
  queueStore: { read: vi.fn(), update: vi.fn() },
}));

import { flushShoppingQueue } from '@/hooks/useOfflineQueue';
import { onSavedChange, savedChangeCount } from '@/lib/change-count';
import type { QueryClient } from '@tanstack/react-query';

const queryClient = {
  invalidateQueries: vi.fn(),
} as unknown as QueryClient;

beforeEach(() => {
  sync.flushQueue.mockReset();
  sync.isFlushing.mockReset().mockReturnValue(false);
});

// Queue sends are plain fetches, which React Query's mutation cache never
// sees: without this count a finish sent on reconnect left Home stale on
// Back (parking lot, 2026-12-07).
describe('flushShoppingQueue and the change count', () => {
  it('counts every change the run sent', async () => {
    sync.flushQueue.mockResolvedValue({ sent: 2, refused: [] });
    const listener = vi.fn();
    const stop = onSavedChange(listener);
    const before = savedChangeCount();
    await flushShoppingQueue(queryClient, 'u1');
    stop();
    expect(savedChangeCount()).toBe(before + 2);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('counts nothing when nothing was sent', async () => {
    sync.flushQueue.mockResolvedValue({ sent: 0, refused: ['Gone'] });
    const before = savedChangeCount();
    await flushShoppingQueue(queryClient, 'u1');
    expect(savedChangeCount()).toBe(before);
  });

  // A call that joins a run already going gets the same result: counting
  // it too would count the run's changes twice.
  it('leaves the count to the call that started the run', async () => {
    sync.isFlushing.mockReturnValue(true);
    sync.flushQueue.mockResolvedValue({ sent: 1, refused: [] });
    const before = savedChangeCount();
    await flushShoppingQueue(queryClient, 'u1');
    expect(savedChangeCount()).toBe(before);
  });
});
