import { encode } from 'next-auth/jwt';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { PrismaClient } from '../src/generated/prisma';
import { assertLocalServer } from '../src/lib/seed/local-db';
import { escapeLikePattern } from '../src/lib/shopping/names';
import { BASE_URL, ENV_FILE, STORAGE_STATE } from '../playwright.config';
import {
  e2eSetup,
  localDatabaseMode,
  SESSION_MAX_AGE_SECONDS,
  sessionCookie,
  sessionToken,
} from './support/target';

/**
 * Signs the suite in: reads the allowlisted user from the shared test
 * database and writes a storage state holding a session cookie minted with
 * the env file's secret, valid for two hours. The file is git-ignored.
 */
export default async function globalSetup() {
  const setup = e2eSetup({
    envText: existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : undefined,
    env: process.env,
    baseURL: BASE_URL,
  });
  const client = new PrismaClient({ datasourceUrl: setup.databaseUrl });
  try {
    // A loopback string can still reach another machine through a tunnel.
    if (localDatabaseMode(process.env)) await assertLocalServer(client);
    const user = await client.user.findFirst({
      // Prisma sends an insensitive equals to ILIKE unescaped: `_` and `%`
      // in an address would act as wildcards (docs/code-map/shopping.md).
      where: {
        email: {
          equals: escapeLikePattern(setup.userEmail),
          mode: 'insensitive',
        },
      },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        role: true,
        householdId: true,
      },
    });
    if (!user) {
      throw new Error(
        localDatabaseMode(process.env)
          ? `No user ${setup.userEmail} in the local database: run yarn e2e:local-db`
          : `No user ${setup.userEmail} in the database: sign in once with Google first`
      );
    }
    const token = await encode({
      token: sessionToken(user),
      secret: setup.secret,
      maxAge: SESSION_MAX_AGE_SECONDS,
    });
    const expires = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
    mkdirSync(dirname(STORAGE_STATE), { recursive: true });
    writeFileSync(
      STORAGE_STATE,
      JSON.stringify({
        cookies: [sessionCookie(token, BASE_URL, expires)],
        origins: [],
      }),
      { mode: 0o600 }
    );
  } finally {
    await client.$disconnect();
  }
}
