import type { ShoppingListItemJson } from '@/lib/queries/shopping';
import { ShoppingRequestError } from '@/lib/shopping/client';
import { canUntick, type ShoppingListLine } from '@/lib/shopping/list-view';

/** What a change to a whole line did with its rows. */
export interface LineActionResult {
  /** Rows whose change waits in the offline queue, in order. */
  queued: string[];
  /** Rows the server refused (404, 409, …), each with its error. */
  refused: { id: string; error: Error }[];
}

const asError = (error: unknown) =>
  error instanceof Error ? error : new Error(String(error));

/**
 * Ticks or unticks every row of a line, one request per row in order
 * (recipes spec, flow 3: "one change per row through the existing tick and
 * offline queue"). When changes must wait, every row is queued; that is
 * asked again before each send, so a change queued meanwhile (the signal
 * dropped during an earlier row) is not overtaken. A row not on the server
 * yet is queued. When a send fails for lack of signal, that row
 * and every one after it are queued, so nothing overtakes it. A failed send
 * is tried again while `retry` allows it (once after a server error, as a
 * one-row change is: `retryShoppingChange`), after `wait`; a row the
 * server still refuses is reported and the rest still go.
 */
export async function sendLineTicks(
  ids: string[],
  checked: boolean,
  deps: {
    send(id: string, checked: boolean): Promise<unknown>;
    queue(id: string, checked: boolean): void;
    mustQueue(): boolean;
    shouldQueue(error: unknown): boolean;
    isLocal(id: string): boolean;
    retry(failureCount: number, error: Error): boolean;
    wait(): Promise<void>;
  }
): Promise<LineActionResult> {
  const result: LineActionResult = { queued: [], refused: [] };
  const queue = (id: string) => {
    deps.queue(id, checked);
    result.queued.push(id);
  };
  if (deps.mustQueue()) {
    ids.forEach(queue);
    return result;
  }
  for (const [index, id] of ids.entries()) {
    if (deps.isLocal(id)) {
      queue(id);
      continue;
    }
    for (let failures = 0; ; failures++) {
      if (deps.mustQueue()) {
        ids.slice(index).forEach(queue);
        return result;
      }
      try {
        await deps.send(id, checked);
        break;
      } catch (error) {
        if (deps.shouldQueue(error)) {
          ids.slice(index).forEach(queue);
          return result;
        }
        if (deps.retry(failures, asError(error))) {
          await deps.wait();
          continue;
        }
        result.refused.push({ id, error: asError(error) });
        break;
      }
    }
  }
  return result;
}

/**
 * Deletes every row of a line: a row waiting to be sent is dropped from the
 * queue, the others go through the list's own delete, one by one. A refusal
 * (the partner ticked it meanwhile, a trip took it) is reported and the rest
 * still go.
 */
export async function deleteLineRows(
  items: Pick<ShoppingListItemJson, 'id' | 'clientId'>[],
  deps: {
    remove(id: string): Promise<unknown>;
    dropLocal(clientId: string): void;
    isLocal(item: Pick<ShoppingListItemJson, 'id' | 'clientId'>): boolean;
  }
): Promise<Pick<LineActionResult, 'refused'>> {
  const refused: LineActionResult['refused'] = [];
  for (const item of items) {
    if (deps.isLocal(item) && item.clientId) {
      deps.dropLocal(item.clientId);
      continue;
    }
    try {
      await deps.remove(item.id);
    } catch (error) {
      refused.push({ id: item.id, error: asError(error) });
    }
  }
  return { refused };
}

/** A delete that was never sent: the browser said it was offline. */
export class NotSentError extends Error {
  constructor() {
    super('Not sent: offline');
    this.name = 'NotSentError';
  }
}

/**
 * Deletes one row on the server, sending nothing while the browser is
 * offline (`NotSentError`), and again after `wait` while `retry` allows it.
 * A failed request may still have gone through, so once one was sent a later
 * `NotSentError` does not replace its error.
 */
export async function sendRowDelete(
  id: string,
  deps: {
    remove(id: string): Promise<unknown>;
    isOnline(): boolean;
    retry(failureCount: number, error: Error): boolean;
    wait(): Promise<void>;
  }
): Promise<void> {
  let sentError: Error | null = null;
  for (let failures = 0; ; failures++) {
    let error: Error;
    try {
      if (!deps.isOnline()) throw new NotSentError();
      await deps.remove(id);
      return;
    } catch (caught) {
      error = asError(caught);
    }
    if (!(error instanceof NotSentError)) sentError = error;
    if (!deps.retry(failures, error)) throw sentError ?? error;
    await deps.wait();
  }
}

/**
 * The toast after a delete that failed (`sendRowDelete()`). A delete does not
 * wait in the offline queue, so one that was never sent says the item stays;
 * the browser's own fetch error says nothing to a shopper. One that got no
 * answer may have gone through, so it does not promise either way. What the
 * server answered is shown as it is. `partly`: other rows of the line went, a
 * row waiting in the queue included, so only some of it stays.
 */
export function deleteFailedMessage(
  error: Error,
  name: string,
  partly = false
): string {
  if (error instanceof ShoppingRequestError) return error.message;
  if (error instanceof NotSentError) {
    return `No signal: ${partly ? 'some of ' : ''}${name} stays on the list. Try again when the signal is back.`;
  }
  return `No answer: ${name} may still be on the list. Check it when the signal is back.`;
}

/**
 * The rows a tap on the line changes: every row of an unticked line, every
 * row of your own ticked line, none of the partner's (it is in their basket).
 */
export function lineTickIds(line: ShoppingListLine, userId: string): string[] {
  if (!line.checked) return line.items.map((item) => item.id);
  return line.items
    .filter((item) => canUntick(item, userId))
    .map((item) => item.id);
}

/**
 * The tick target's name: what a tap does ("Tick Milk", "Untick Milk"), or
 * whose basket the partner's line is in. The line's text is its description.
 */
export function lineTickLabel(line: ShoppingListLine, userId: string): string {
  const name = line.kind.name;
  if (line.checked && line.checkedById !== userId) {
    return `${name}, ticked by ${line.checkedBy ?? 'your partner'}`;
  }
  return line.checked ? `Untick ${name}` : `Tick ${name}`;
}

/**
 * What a tap anywhere on the line's tick target does (UI pass, batch 1
 * item 5): nothing on the partner's ticked line (disabled: it is in their
 * basket), else flip the line for `lineTickIds()`'s rows.
 */
export function lineTickTarget(
  line: ShoppingListLine,
  userId: string
): { disabled: boolean; ids: string[]; checked: boolean } {
  const disabled = line.checked && line.checkedById !== userId;
  return {
    disabled,
    ids: disabled ? [] : lineTickIds(line, userId),
    checked: !line.checked,
  };
}

/** The question before a line of two or more rows goes from the list. */
export function deleteLineQuestion(line: ShoppingListLine): {
  title: string;
  description: string;
  action: string;
} {
  return {
    title: `Remove ${line.kind.name} from the list (added ${line.items.length} times)?`,
    description: line.dishes
      ? `They are on the list for ${line.dishes}.`
      : 'Each was added separately.',
    action: 'Remove',
  };
}
