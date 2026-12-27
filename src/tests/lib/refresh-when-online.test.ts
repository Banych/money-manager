import { refreshWhenOnline } from '@/lib/refresh-when-online';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let online = true;
let page: EventTarget;

beforeEach(() => {
  online = true;
  page = new EventTarget();
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', {
    get onLine() {
      return online;
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

const signalBack = () => {
  online = true;
  page.dispatchEvent(new Event('online'));
};

describe('refreshWhenOnline', () => {
  it('refreshes at once with a signal, and not again when it returns', () => {
    const refresh = vi.fn();
    refreshWhenOnline(refresh);
    expect(refresh).toHaveBeenCalledTimes(1);
    signalBack();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('waits for the signal, then refreshes once', () => {
    const refresh = vi.fn();
    online = false;
    // Coming back to the app twice while offline owes one refresh.
    refreshWhenOnline(refresh);
    refreshWhenOnline(refresh);
    expect(refresh).not.toHaveBeenCalled();
    signalBack();
    signalBack();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('drops the owed refresh when cancelled', () => {
    const refresh = vi.fn();
    online = false;
    refreshWhenOnline(refresh)();
    signalBack();
    expect(refresh).not.toHaveBeenCalled();
  });
});
