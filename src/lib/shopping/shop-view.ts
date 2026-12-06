import type {
  ShoppingListGroup,
  ShoppingListLine,
} from '@/lib/shopping/list-view';

/**
 * The shopping screen's rules (UI redesign spec, "The plan of PRs" item 4):
 * shop mode, its progress, its sections, and the rows/tiles choice.
 */

/** How the list's lines are drawn: option 1's rows or option 3's tiles. */
export type ListView = 'rows' | 'tiles';

/** Where the rows/tiles choice is kept, per device. */
export const LIST_VIEW_KEY = 'money-manager:shopping-view';

/** A stored choice, read defensively: anything but "tiles" is rows. */
export function parseListView(value: string | null | undefined): ListView {
  return value === 'tiles' ? 'tiles' : 'rows';
}

const isMine = (line: ShoppingListLine, userId: string) =>
  line.checked && line.checkedById === userId;

/**
 * Shop mode is on while the user has a tick no trip has taken yet: every
 * line on the open list is off-trip, so any own tick is one "Finish trip"
 * would log.
 */
export function isShopMode(lines: ShoppingListLine[], userId: string): boolean {
  return lines.some((line) => isMine(line, userId));
}

export interface ShoppingProgress {
  /** Lines ticked by anyone. */
  done: number;
  /** Every line on the list. */
  total: number;
  /** Lines in this user's basket. */
  mine: number;
  /** Lines in anyone else's basket. */
  partner: number;
  /** The first other ticker's name, as the list shows it; null if unknown. */
  partnerName: string | null;
}

/**
 * "N of M": lines ticked by either partner out of every line on the list,
 * counted as the list shows them (one line per kind, ticked rows per person).
 */
export function shoppingProgress(
  lines: ShoppingListLine[],
  userId: string
): ShoppingProgress {
  const mine = lines.filter((line) => isMine(line, userId)).length;
  const others = lines.filter((line) => line.checked && !isMine(line, userId));
  return {
    done: mine + others.length,
    total: lines.length,
    mine,
    partner: others.length,
    partnerName: others.find((line) => line.checkedBy)?.checkedBy ?? null,
  };
}

export interface ShopSections {
  /** The aisles with what is still to get; empty aisles are left out. */
  aisles: ShoppingListGroup[];
  /** This user's ticked lines, in aisle order. */
  mine: ShoppingListLine[];
  /** Everyone else's ticked lines, in aisle order. */
  partner: ShoppingListLine[];
}

/**
 * Shop mode's sections: what is left by aisle, then your basket, then the
 * partner's (shown collapsed).
 */
export function shopSections(
  groups: ShoppingListGroup[],
  userId: string
): ShopSections {
  const lines = groups.flatMap((group) => group.lines);
  return {
    aisles: groups
      .map((group) => ({
        ...group,
        lines: group.lines.filter((line) => !line.checked),
      }))
      .filter((group) => group.lines.length > 0),
    mine: lines.filter((line) => isMine(line, userId)),
    partner: lines.filter((line) => line.checked && !isMine(line, userId)),
  };
}

/** A basket's heading: "Your basket", "Olena's basket" or "Partner's basket". */
export function basketLabel(name: string | null): string {
  return name ? `${name}'s basket` : "Partner's basket";
}
