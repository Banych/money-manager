'use client';

import type { ShoppingProgress } from '@/lib/shopping/shop-view';
import { cn } from '@/lib/utils';
import { useEffect, useRef, useState } from 'react';

/**
 * Shop mode's cobalt block: "N of M" with your basket and the partner's as
 * two segments of one bar. Once it scrolls away under the top bar, a thin
 * bar with the count takes its place at the top.
 *
 * The block itself stays in the page's flow at its full height; the thin bar
 * is fixed, outside the flow. So the swap never changes the page's height,
 * and the browser's scroll anchoring or a short page cannot scroll it back
 * and forth between the two.
 */
export default function ShoppingHero({
  progress,
}: {
  progress: ShoppingProgress;
}) {
  const block = useRef<HTMLElement>(null);
  const [topBar, setTopBar] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  // The sticky top bar's height, kept current (it changes while the session
  // loads).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('[data-top-bar]');
    if (!bar) return;
    const measure = () => setTopBar(bar.offsetHeight);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = block.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setCollapsed(
          !entry.isIntersecting && entry.boundingClientRect.top < topBar
        ),
      { rootMargin: `-${topBar}px 0px 0px 0px` }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [topBar]);

  const { done, total, mine, partner, partnerName } = progress;
  const percent = (count: number) => (total > 0 ? (count / total) * 100 : 0);
  const bar = (
    <div
      aria-hidden
      className="bg-primary-foreground/25 flex h-1.5 w-full overflow-hidden rounded-full"
    >
      <div
        className="bg-primary-foreground h-full"
        style={{ width: `${percent(mine)}%` }}
      />
      <div
        className="bg-shopping h-full"
        style={{ width: `${percent(partner)}%` }}
      />
    </div>
  );

  return (
    <>
      <section
        ref={block}
        aria-label={`In the shop: ${done} of ${total} in a basket`}
        className="bg-primary text-primary-foreground -mx-4 -mt-6 mb-4 rounded-b-3xl px-5 pt-4 pb-4 md:mx-0 md:mt-0 md:rounded-3xl"
      >
        <p className="text-sm font-medium">In the shop</p>
        <p className="mt-1 text-5xl leading-tight font-extrabold [font-stretch:75%]">
          {done} of {total}
        </p>
        <div className="mt-3">{bar}</div>
        <div className="mt-2 flex justify-between gap-3 text-xs">
          <span className="flex items-center gap-1.5">
            <span
              aria-hidden
              className="bg-primary-foreground h-2 w-2 rounded-full"
            />
            {mine} in your basket
          </span>
          {partner > 0 && (
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden
                className="bg-shopping h-2 w-2 rounded-full"
              />
              {partner} in {partnerName ?? 'your partner'}&apos;s
            </span>
          )}
        </div>
      </section>
      <div
        aria-hidden
        className={cn(
          'bg-primary text-primary-foreground fixed inset-x-0 z-40 transition-opacity',
          collapsed ? 'opacity-100' : 'pointer-events-none opacity-0'
        )}
        style={{ top: topBar }}
      >
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-5 py-2">
          <p className="shrink-0 text-sm font-bold">
            {done} of {total}
          </p>
          {bar}
        </div>
      </div>
    </>
  );
}
