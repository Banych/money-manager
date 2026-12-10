'use client';

import { Button } from '@/components/ui/button';
import { useEntryQueue, useEntryQueueSender } from '@/hooks/useEntryQueue';
import {
  failedEntryText,
  waitingEntriesText,
} from '@/lib/transactions/entry-queue-view';
import { useSession } from 'next-auth/react';

/**
 * Sends money entries made without signal from any page, and says what
 * still waits and what was given up (money entry queue spec, decision 5).
 */
export default function EntryQueueSync() {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  if (!userId) return null;
  return <EntrySender userId={userId} />;
}

function EntrySender({ userId }: { userId: string }) {
  useEntryQueueSender(userId);
  const { queue, discard, retry } = useEntryQueue(userId);
  const waiting = queue.entries.length;
  if (waiting === 0 && queue.failed.length === 0) return null;
  return (
    <div className="bg-card border-b text-sm">
      {waiting > 0 && (
        <p
          className="px-4 py-2 text-center"
          role="status"
        >
          {waitingEntriesText(waiting)}
        </p>
      )}
      {queue.failed.map((failed) => (
        <div
          key={failed.input.clientId}
          className="flex flex-wrap items-center gap-2 border-t px-4 py-2"
          role="alert"
        >
          <p className="min-w-0 flex-1">{failedEntryText(failed)}</p>
          {failed.maybeSaved && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => retry(failed.input.clientId)}
            >
              Try again
            </Button>
          )}
          <Button
            size="sm"
            variant="ghost"
            onClick={() => discard(failed.input.clientId)}
          >
            Dismiss
          </Button>
        </div>
      ))}
    </div>
  );
}
