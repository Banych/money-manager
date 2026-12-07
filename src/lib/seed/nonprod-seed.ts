import type { PrismaClient } from '@/generated/prisma';
import { createRecipe, replaceRecipe } from '@/lib/recipes/recipes';
import {
  LEGACY_SEED_IDS,
  SEED_ACCOUNTS,
  SEED_KINDS,
  SEED_LIST_ITEMS,
  SEED_RECIPES,
  SEED_TRANSACTIONS,
  type SeedListItem,
} from '@/lib/seed/seed-data';
import { findOrCreateKind } from '@/lib/shopping/kinds';
import { escapeLikePattern } from '@/lib/shopping/names';
import { recomputeAccountBalance } from '@/lib/transactions/balance';
import type { RecipeInput } from '@/lib/validators/recipe.validator';

export interface SeedReport {
  householdId: string;
  /** The household has a second user, who ticks and logs some rows. */
  partner: boolean;
  accounts: number;
  transactions: number;
  kinds: number;
  listItems: { created: number; reset: number };
  recipes: { created: number; replaced: number };
}

/** `daysAgo` days before `today`, at 12:00 UTC. */
const dayBefore = (today: Date, daysAgo: number) =>
  new Date(
    Date.UTC(
      today.getUTCFullYear(),
      today.getUTCMonth(),
      today.getUTCDate() - daysAgo,
      12
    )
  );

/**
 * Moves seed rows off their pre-cuid ids; the foreign keys cascade the new
 * ids (`ON UPDATE CASCADE`). Where both ids exist (a seed from an older
 * checkout ran after the new one), `nonprod` keeps one set: every entry
 * still in an old account moves to its new one first (entries logged there
 * by hand, and a renamed seed entry, keep their ids and trip links), then
 * the old seed entries and the then-empty old accounts are deleted. Lost
 * with them: a trip's link to a deleted old seed entry (`SetNull`), and,
 * once the balance check is merged, a bank check on an old account
 * (cascade). Returns the accounts the deleted entries were in, for the
 * recompute.
 */
async function renameLegacyIds(client: PrismaClient): Promise<string[]> {
  for (const { model, from, to } of LEGACY_SEED_IDS) {
    const where = { id: to };
    const taken =
      model === 'account'
        ? await client.financialAccount.findUnique({ where })
        : await client.transaction.findUnique({ where });
    if (taken) continue;
    const rename = { where: { id: from }, data: { id: to } };
    if (model === 'account') await client.financialAccount.updateMany(rename);
    else await client.transaction.updateMany(rename);
  }
  const leftovers = (model: 'account' | 'transaction') =>
    LEGACY_SEED_IDS.filter((row) => row.model === model).map((row) => row.from);
  for (const { model, from, to } of LEGACY_SEED_IDS) {
    if (model !== 'account') continue;
    await client.transaction.updateMany({
      where: { accountId: from },
      data: { accountId: to },
    });
  }
  // An old seed entry moved in the app to another account leaves it here;
  // that account is recomputed with the seed's.
  const deletedFrom = await client.transaction.findMany({
    where: { id: { in: leftovers('transaction') } },
    select: { accountId: true },
  });
  await client.transaction.deleteMany({
    where: { id: { in: leftovers('transaction') } },
  });
  await client.financialAccount.deleteMany({
    where: { id: { in: leftovers('account') } },
  });
  return deletedFrom.map((row) => row.accountId);
}

/**
 * Writes the seed rows (`seed-data.ts`) into the only household, safely
 * again and again: accounts and transactions are upserted by their fixed
 * ids (dates move with `today`) and their balances recomputed; kinds are
 * found or created by name; list items are found by `clientId` and reset,
 * or replaced when a trip took them; recipes are found by name and
 * replaced. Nothing that is not the seed's is changed or deleted, except
 * what `renameLegacyIds()` moves off an old seed account.
 *
 * Runs on the client itself, never in one transaction: the kind and recipe
 * helpers re-read after a unique violation, which an aborted transaction
 * would refuse.
 */
export async function seedNonprod(
  client: PrismaClient,
  today: Date
): Promise<SeedReport> {
  const households = await client.household.findMany({
    take: 2,
    select: { id: true },
  });
  if (households.length !== 1) {
    throw new Error('Expected exactly one household');
  }
  const householdId = households[0].id;
  const users = await client.user.findMany({
    where: { householdId },
    orderBy: { createdAt: 'asc' },
    take: 2,
    select: { id: true },
  });
  if (users.length === 0) {
    throw new Error('No user in the household yet: sign in once first');
  }
  const author = users[0].id;
  const partner = users[1]?.id ?? null;

  const emptiedAccounts = await renameLegacyIds(client);

  // A seed entry moved to another account in the app goes back below; that
  // account's balance is recomputed too, or it keeps the entry's amount.
  const movedFrom = await client.transaction.findMany({
    where: { id: { in: SEED_TRANSACTIONS.map((row) => row.id) } },
    select: { accountId: true },
  });
  const seedAccountIds = new Set(SEED_ACCOUNTS.map((account) => account.id));
  const otherAccounts = [
    ...new Set([...movedFrom.map((row) => row.accountId), ...emptiedAccounts]),
  ].filter((id) => !seedAccountIds.has(id));

  for (const account of SEED_ACCOUNTS) {
    const { id, ...fields } = account;
    await client.financialAccount.upsert({
      where: { id },
      create: { id, ...fields, householdId, userId: author },
      update: { ...fields, householdId },
    });
  }
  for (const row of SEED_TRANSACTIONS) {
    const data = {
      accountId: row.accountId,
      userId: row.byPartner && partner ? partner : author,
      type: row.type,
      amount: row.amount,
      category: row.category,
      description: row.description,
      date: dayBefore(today, row.daysAgo),
    };
    await client.transaction.upsert({
      where: { id: row.id },
      create: { id: row.id, ...data },
      update: data,
    });
  }
  for (const accountId of [...seedAccountIds, ...otherAccounts]) {
    await client.$transaction((tx) =>
      recomputeAccountBalance(tx, accountId, householdId)
    );
  }

  const categories = await client.productCategory.findMany({
    where: { householdId },
    select: { id: true, name: true },
  });
  const categoryId = (name: string) =>
    categories.find((category) => category.name === name)?.id;
  const kindIds = new Map<string, string>();
  for (const kind of SEED_KINDS) {
    const { id } = await findOrCreateKind(
      client,
      householdId,
      kind.name,
      categoryId(kind.category)
    );
    kindIds.set(kind.name, id);
  }
  const kindId = (name: string) => {
    const id = kindIds.get(name);
    if (!id) throw new Error(`Seed kind ${name} is not in SEED_KINDS`);
    return id;
  };

  const listItems = await seedListItems(
    client,
    householdId,
    author,
    partner,
    kindId,
    today
  );

  const recipes = { created: 0, replaced: 0 };
  for (const recipe of SEED_RECIPES) {
    const input: RecipeInput = {
      name: recipe.name,
      servings: recipe.servings,
      method: recipe.method,
      ingredients: recipe.ingredients.map(({ kind, ...rest }) => ({
        kindId: kindId(kind),
        ...rest,
      })),
    };
    const existing = await client.recipe.findFirst({
      where: {
        householdId,
        name: { equals: escapeLikePattern(recipe.name), mode: 'insensitive' },
      },
      select: { id: true },
    });
    if (existing) {
      await replaceRecipe(client, householdId, existing.id, input);
      recipes.replaced += 1;
    } else {
      await createRecipe(client, householdId, author, input);
      recipes.created += 1;
    }
  }

  return {
    householdId,
    partner: partner !== null,
    accounts: SEED_ACCOUNTS.length,
    transactions: SEED_TRANSACTIONS.length,
    kinds: SEED_KINDS.length,
    listItems,
    recipes,
  };
}

/**
 * The seed's list items, by `clientId`: one still on the list is reset to
 * its seeded amount and tick; one a trip took keeps its history and loses
 * the `clientId`, and a fresh row takes it; a missing one is created. A
 * row the partner ticks is left out when there is no partner.
 */
async function seedListItems(
  client: PrismaClient,
  householdId: string,
  author: string,
  partner: string | null,
  kindId: (name: string) => string,
  today: Date
) {
  const clientIdOf = (item: SeedListItem) => `seed:${item.key}`;
  const stored = await client.shoppingListItem.findMany({
    where: {
      householdId,
      clientId: { in: SEED_LIST_ITEMS.map(clientIdOf) },
    },
    select: { id: true, clientId: true, tripId: true },
  });
  const counts = { created: 0, reset: 0 };
  for (const item of SEED_LIST_ITEMS) {
    const tickedBy =
      item.tickedBy === 'partner'
        ? partner
        : item.tickedBy === 'author'
          ? author
          : null;
    if (item.tickedBy === 'partner' && !partner) continue;
    const fields = {
      kindId: kindId(item.kind),
      productId: null,
      quantity: item.quantity ?? null,
      unit: item.unit ?? null,
      note: null,
      recipeId: null,
      checkedAt: tickedBy ? today : null,
      checkedById: tickedBy,
    };
    const row = stored.find((entry) => entry.clientId === clientIdOf(item));
    if (row && row.tripId === null) {
      await client.shoppingListItem.update({
        where: { id: row.id },
        data: fields,
      });
      counts.reset += 1;
      continue;
    }
    if (row) {
      await client.shoppingListItem.update({
        where: { id: row.id },
        data: { clientId: null },
      });
    }
    await client.shoppingListItem.create({
      data: {
        ...fields,
        householdId,
        addedById: author,
        clientId: clientIdOf(item),
      },
    });
    counts.created += 1;
  }
  return counts;
}
