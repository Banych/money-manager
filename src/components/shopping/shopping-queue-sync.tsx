'use client';

import {
  useOfflineQueue,
  useOfflineQueueSender,
} from '@/hooks/useOfflineQueue';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Sends the shopping queue from any page, and off the list says that
 * something is still waiting or was refused (the list shows the details).
 */
export default function ShoppingQueueSync() {
  const { data: session } = useSession();
  const userId = session?.user?.id;
  if (!userId) return null;
  return <QueueSender userId={userId} />;
}

function QueueSender({ userId }: { userId: string }) {
  useOfflineQueueSender(userId);
  const { state } = useOfflineQueue(userId);
  const pathname = usePathname();
  const waiting = state.changes.length;
  const failed = state.failed.length;
  if (pathname.startsWith('/shopping') || (waiting === 0 && failed === 0)) {
    return null;
  }
  return (
    <Link
      href="/shopping"
      className="block border-b border-shopping bg-shopping px-4 py-2 text-center text-sm text-shopping-foreground"
    >
      {failed > 0
        ? 'A trip made without signal was not saved: open the shopping list.'
        : `${waiting} shopping ${waiting === 1 ? 'change' : 'changes'} waiting to send`}
    </Link>
  );
}
