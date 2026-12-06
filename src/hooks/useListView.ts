'use client';

import {
  LIST_VIEW_KEY,
  parseListView,
  type ListView,
} from '@/lib/shopping/shop-view';
import { useCallback, useEffect, useState } from 'react';

/**
 * The rows/tiles choice, kept per device in `localStorage`. Rows until the
 * stored choice is read after mount, so the server render and the first
 * client render agree.
 */
export function useListView(): [ListView, (view: ListView) => void] {
  const [view, setViewState] = useState<ListView>('rows');

  useEffect(() => {
    try {
      setViewState(parseListView(localStorage.getItem(LIST_VIEW_KEY)));
    } catch {
      // Storage can be off (private mode); rows it is.
    }
  }, []);

  const setView = useCallback((next: ListView) => {
    setViewState(next);
    try {
      localStorage.setItem(LIST_VIEW_KEY, next);
    } catch {
      // Not kept; the choice still holds until the page is left.
    }
  }, []);

  return [view, setView];
}
