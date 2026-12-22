'use client';

import AddListItemForm from '@/components/shopping/add-list-item-form';
import AisleHeading from '@/components/shopping/aisle-heading';
import FinishTripDialog from '@/components/shopping/finish-trip-dialog';
import ShoppingHero from '@/components/shopping/shopping-hero';
import ShoppingListLine from '@/components/shopping/shopping-list-line';
import ShoppingListTile from '@/components/shopping/shopping-list-tile';
import ShoppingTabs from '@/components/shopping/shopping-tabs';
import { Button } from '@/components/ui/button';
import PageHeading from '@/components/ui/page-heading';
import EmptyState from '@/components/ui/empty-state';
import { useAccounts } from '@/hooks/useAccounts';
import { useCreateTransaction } from '@/hooks/useTransactions';
import { formatMoney } from '@/lib/format-money';
import { transactionAddedMessage } from '@/lib/transaction-entry';
import { toast } from 'sonner';
import { useOfflineQueue } from '@/hooks/useOfflineQueue';
import {
  useDeleteListItem,
  useProductCategories,
  useShoppingList,
} from '@/hooks/useShoppingList';
import { usePendingTrips, useShops } from '@/hooks/useShoppingTrips';
import { useListView } from '@/hooks/useListView';
import { aisleColor } from '@/lib/colors';
import { cn } from '@/lib/utils';
import { applyQueueToList } from '@/lib/shopping/offline-queue';
import type {
  ProductCategoryJson,
  ShoppingListItemJson,
} from '@/lib/queries/shopping';
import type { PendingTripJson } from '@/lib/queries/shopping-trips';
import {
  groupShoppingList,
  type ShoppingListLine as Line,
} from '@/lib/shopping/list-view';
import {
  basketLabel,
  isShopMode,
  shoppingProgress,
  shopSections,
} from '@/lib/shopping/shop-view';
import {
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  ShoppingCart,
} from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface ShoppingPageClientProps {
  userId: string;
  /** The user's name as the list shows it (\`authorName()\`). */
  userName: string | null;
  initialItems: ShoppingListItemJson[];
  initialCategories: ProductCategoryJson[];
  initialPendingTrips: PendingTripJson[];
  /** The request's zone: the server and the browser print the same day. */
  timeZone: string;
}

/**
 * The shared shopping list (UI redesign, Shopping): tabs, the add form, the
 * list by aisle as rows or tiles; in shop mode (an own tick not on a trip)
 * the cobalt progress block, your basket, the partner's collapsed, and
 * "Finish trip" kept at the bottom.
 */
export default function ShoppingPageClient({
  userId,
  userName,
  initialItems,
  initialCategories,
  initialPendingTrips,
  timeZone,
}: ShoppingPageClientProps) {
  const [finishing, setFinishing] = useState(false);
  const { data: serverItems = [] } = useShoppingList(initialItems);
  const { state: queue, flush, discard } = useOfflineQueue(userId);
  // Fetched while there is signal, so finishing works without it.
  const { data: accounts = [] } = useAccounts();
  const { mutate: logExpense, isPending: loggingExpense } =
    useCreateTransaction();
  useShops();
  const items = applyQueueToList(serverItems, queue, {
    id: userId,
    name: userName,
  });
  const waiting = queue.changes.length;
  const { data: categories = [] } = useProductCategories(initialCategories);
  const { mutate: deleteItem } = useDeleteListItem(userId);

  const groups = groupShoppingList(items);
  const lines = groups.flatMap((group) => group.lines);
  const progress = shoppingProgress(lines, userId);
  const shopping = isShopMode(lines, userId);
  const sections = shopSections(groups, userId);
  // Seeds the pending trips the tab row counts.
  usePendingTrips(initialPendingTrips);
  const [view, setView] = useListView();
  const [partnerOpen, setPartnerOpen] = useState(false);

  // Entering shop mode puts the cobalt block above the list, and leaving it
  // takes the block away: scroll by the same amount, so the list stays under
  // the finger and a quick second tap lands on the line it was meant for.
  const listRef = useRef<HTMLDivElement>(null);
  const listOffset = useRef<{ shopping: boolean; offset: number } | null>(null);
  // The scroll position as of the last scroll event, so the effect below
  // starts from where the page was before this render changed it.
  const lastScroll = useRef(0);
  useEffect(() => {
    const track = () => {
      lastScroll.current = window.scrollY;
    };
    track();
    window.addEventListener('scroll', track, { passive: true });
    return () => window.removeEventListener('scroll', track);
  }, []);
  useLayoutEffect(() => {
    const node = listRef.current;
    if (!node) {
      // An empty list: nothing to hold in place, and an old offset must not
      // carry over to the list that comes back.
      listOffset.current = null;
      return;
    }
    const offset = () => node.getBoundingClientRect().top + window.scrollY;
    const previous = listOffset.current;
    if (previous && previous.shopping !== shopping) {
      // An absolute position from before this render: at the end of the
      // page the browser has already pulled the scroll back to the shorter
      // page, and its scroll anchoring may have moved it too. Anchoring stays
      // on for everything else (a banner above the list, the partner's lines).
      window.scrollTo(0, lastScroll.current + offset() - previous.offset);
      lastScroll.current = window.scrollY;
    }
    listOffset.current = { shopping, offset: offset() };
  });

  const renderLines = (sectionLines: Line[]) =>
    view === 'tiles' ? (
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {sectionLines.map((line) => (
          <ShoppingListTile
            key={line.key}
            line={line}
            userId={userId}
          />
        ))}
      </ul>
    ) : (
      <ul className="divide-y rounded-2xl bg-card">
        {sectionLines.map((line) => (
          <ShoppingListLine
            key={line.key}
            line={line}
            userId={userId}
            onDeleteItem={(item) => deleteItem(item)}
          />
        ))}
      </ul>
    );

  const section = (
    key: string,
    label: string,
    dot: string,
    sectionLines: Line[]
  ) => (
    <section
      key={key}
      aria-labelledby={`shopping-group-${key}`}
    >
      <AisleHeading
        id={`shopping-group-${key}`}
        label={label}
        color={dot}
        count={sectionLines.length}
      />
      {renderLines(sectionLines)}
    </section>
  );

  return (
    <div className="container mx-auto max-w-2xl px-4 py-6">
      <PageHeading className={cn('mb-3', shopping && 'sr-only')}>
        Shopping list
      </PageHeading>
      {shopping && <ShoppingHero progress={progress} />}
      <ShoppingTabs
        current="list"
        seed={{
          items: initialItems,
          trips: initialPendingTrips,
          user: { id: userId, name: userName },
        }}
      />

      {waiting > 0 && (
        <div className="mb-3 flex items-center justify-between rounded-xl border border-shopping bg-shopping/25 px-3 py-2 text-sm text-foreground">
          <span>
            {waiting} {waiting === 1 ? 'change' : 'changes'} waiting to send
          </span>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => void flush()}
          >
            Send now
          </Button>
        </div>
      )}
      {queue.changes.map((change) =>
        change.type === 'finish' ? (
          <p
            key={change.id}
            className="mb-3 rounded-xl border border-shopping bg-shopping/25 px-3 py-2 text-sm text-foreground"
          >
            Trip at {change.shopName}: waiting to send.
          </p>
        ) : null
      )}
      {queue.failed.map((failed) => {
        const account = failed.payment
          ? accounts.find((a) => a.id === failed.payment!.accountId)
          : undefined;
        const paid =
          failed.payment && account
            ? formatMoney(failed.payment.amount, account.currency)
            : failed.payment?.amount.toFixed(2);
        return (
          <div
            key={failed.id}
            role="alert"
            className="mb-3 space-y-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground"
          >
            <p>
              The trip at {failed.shopName} made without signal was not saved:{' '}
              {failed.message}.
              {paid &&
                ` You paid ${paid}${account ? ` from ${account.name}` : ''}.`}
            </p>
            <div className="flex gap-2">
              {failed.payment && (
                <Button
                  type="button"
                  className="h-11"
                  disabled={loggingExpense}
                  onClick={() => {
                    const payment = failed.payment!;
                    logExpense(
                      {
                        amount: payment.amount,
                        type: 'EXPENSE',
                        date: payment.date,
                        accountId: payment.accountId,
                        category: 'Food & Groceries',
                        description: failed.shopName,
                      },
                      {
                        onSuccess: () => {
                          toast.success(
                            transactionAddedMessage(
                              'EXPENSE',
                              payment.amount,
                              account?.currency
                            )
                          );
                          discard(failed.id);
                        },
                      }
                    );
                  }}
                >
                  Log as expense
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                className="h-11"
                onClick={() => discard(failed.id)}
              >
                Discard
              </Button>
            </div>
          </div>
        );
      })}

      <AddListItemForm
        categories={categories}
        userId={userId}
        items={items}
      />

      {lines.length > 0 && (
        <div
          role="group"
          aria-label="Show the list as"
          className="mt-4 flex justify-end gap-1"
        >
          {(
            [
              ['rows', 'Rows', List],
              ['tiles', 'Tiles', LayoutGrid],
            ] as const
          ).map(([value, label, Icon]) => (
            <Button
              key={value}
              type="button"
              variant="ghost"
              className={cn(
                'h-11 gap-1.5',
                // The app's other "selected" look (the filter chips).
                view === value &&
                  'bg-foreground text-background hover:bg-foreground/90 hover:text-background dark:hover:bg-foreground/90'
              )}
              aria-pressed={view === value}
              onClick={() => setView(value)}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>
      )}

      <FinishTripDialog
        userId={userId}
        open={finishing}
        onOpenChange={setFinishing}
        tickedCount={progress.mine}
        timeZone={timeZone}
      />

      {groups.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart className="h-12 w-12" />}
          title="Nothing on the list"
          description="Add what the household needs above; it shows up on both phones."
        />
      ) : shopping ? (
        <div
          ref={listRef}
          className="mt-2 space-y-6"
        >
          {sections.aisles.length > 0 ? (
            sections.aisles.map((group) =>
              section(
                group.key,
                group.label,
                aisleColor(group.label),
                group.lines
              )
            )
          ) : (
            <p className="text-muted-foreground">Everything is in a basket.</p>
          )}
          {section('mine', 'Your basket', 'var(--primary)', sections.mine)}
          {sections.partner.length > 0 && (
            <section aria-labelledby="shopping-group-partner">
              <h2 id="shopping-group-partner">
                <button
                  type="button"
                  aria-expanded={partnerOpen}
                  aria-controls="shopping-partner-lines"
                  onClick={() => setPartnerOpen((open) => !open)}
                  className="flex min-h-11 w-full items-center gap-2 text-sm font-bold"
                >
                  <span
                    aria-hidden
                    className="h-2.5 w-2.5 shrink-0 rounded-sm bg-shopping"
                  />
                  <span className="flex-1 text-left">
                    {basketLabel(progress.partnerName)}
                  </span>
                  <span className="font-medium text-muted-foreground">
                    {sections.partner.length}
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-4 w-4 text-muted-foreground transition-transform',
                      partnerOpen && 'rotate-180'
                    )}
                  />
                </button>
              </h2>
              <div
                id="shopping-partner-lines"
                hidden={!partnerOpen}
              >
                {renderLines(sections.partner)}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div
          ref={listRef}
          className="mt-2 space-y-6"
        >
          {groups.map((group) =>
            section(
              group.key,
              group.label,
              aisleColor(group.label),
              group.lines
            )
          )}
        </div>
      )}

      {progress.mine > 0 && (
        <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 mt-6 md:bottom-4">
          <Button
            type="button"
            className="h-14 w-full justify-between rounded-2xl px-5 text-base font-bold shadow-lg"
            onClick={() => setFinishing(true)}
          >
            <span>Finish trip</span>
            <span className="flex items-center gap-1">
              {progress.mine} {progress.mine === 1 ? 'item' : 'items'}
              <ChevronRight
                aria-hidden
                className="size-5"
              />
            </span>
          </Button>
        </div>
      )}
    </div>
  );
}
