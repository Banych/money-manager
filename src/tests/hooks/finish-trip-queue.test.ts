import { useFinishTrip } from '@/hooks/useShoppingTrips';
import { createQueryClient } from '@/lib/query-client';
import { failedTripExpense, settleChange } from '@/lib/shopping/offline-queue';
import { queueStore } from '@/lib/shopping/queue-store';
import { QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const USER = 'u1';
const TRIP = '7d1f3a52-0b0e-4a53-9d0b-6f0b7f1f0a11';

/** Finishes a trip through the dialog's hook. */
function finish() {
  let mutateAsync: ReturnType<typeof useFinishTrip>['mutateAsync'] | undefined;
  const Dialog = () => {
    mutateAsync = useFinishTrip(USER).mutateAsync;
    return null;
  };
  renderToStaticMarkup(
    createElement(
      QueryClientProvider,
      { client: createQueryClient() },
      createElement(Dialog)
    )
  );
  return mutateAsync!({
    input: {
      clientId: TRIP,
      shopName: 'Lidl',
      payment: {
        mode: 'log',
        accountId: 'a1',
        amount: 12.5,
        date: '2026-12-26T10:00:00.000Z',
      },
    },
    shopName: 'Lidl',
  });
}

describe('useFinishTrip without signal', () => {
  afterEach(() => {
    queueStore.clearAll();
    vi.unstubAllGlobals();
  });

  // The server keeps the trip's id on the expense it logs. A trip given up
  // on after a save the phone did not hear of must ask for that expense.
  it("queues the trip under its own id, which a given-up trip's expense sends", async () => {
    vi.stubGlobal('navigator', { onLine: false });
    await expect(finish()).resolves.toEqual({ id: null });

    const queued = queueStore.snapshot(USER);
    expect(queued.changes.map(({ id }) => id)).toEqual([TRIP]);

    const { failed } = settleChange(queued, queued.changes[0].id, {
      kind: 'refused',
      message: 'Internal Server Error',
    });
    expect(failedTripExpense(failed[0])?.clientId).toBe(TRIP);
  });
});
