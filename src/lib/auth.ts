import { PrismaAdapter } from '@next-auth/prisma-adapter';
import { getServerSession, NextAuthOptions } from 'next-auth';
import GoogleProvider from 'next-auth/providers/google';
import { isAllowedEmail } from './allowlist';
import { db } from './db';
import { resolveHouseholdId } from './household';

export const authConfig: NextAuthOptions = {
  adapter: PrismaAdapter(db),
  session: {
    strategy: 'jwt',
  },
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    }),
  ],
  callbacks: {
    // Runs before the adapter creates a user row, so a refused account
    // leaves none. A refusal goes to `pages.error` as `error=AccessDenied`.
    signIn: async ({ account, profile }) => {
      if (
        profile &&
        account?.provider === 'google' &&
        'email_verified' in profile &&
        !profile.email_verified
      ) {
        return false;
      }
      return isAllowedEmail(profile?.email);
    },
    async redirect({ url, baseUrl }) {
      // If user just signed in, redirect to dashboard
      if (url.endsWith('/signin')) {
        return `${baseUrl}/dashboard`;
      }
      // Allows relative callback URLs
      if (url.startsWith('/')) return `${baseUrl}${url}`;
      // Allows callback URLs on the same origin, over http(s) only: a
      // `blob:` URL reports its inner origin, so it would pass the check.
      try {
        const target = new URL(url);
        const web = target.protocol === 'https:' || target.protocol === 'http:';
        if (web && target.origin === baseUrl) return url;
      } catch {
        // Not a URL at all.
      }
      return `${baseUrl}/dashboard`;
    },
    async jwt({ token, user, account }) {
      // On initial sign in, user object is available
      if (account && user) {
        token.id = user.id;
        token.name = user.name;
        token.email = user.email;
        token.image = user.image;
        token.role = user.role || 'USER';
      }
      // Every token without a household (a first sign-in, a cookie from
      // before households) reads the user's row on each request until it has
      // one. The backfilled token is saved only when the client fetches
      // /api/auth/session; getServerSession cannot set a cookie.
      if (token.id && !token.householdId) {
        const householdId = await resolveHouseholdId(db, token.id);
        if (householdId) token.householdId = householdId;
      }
      return token;
    },
    async session({ session, token }) {
      // Revocation: an address removed from ALLOWED_EMAILS keeps its cookie,
      // but its session loses `user`, as does one with no household yet.
      // useSession() still reports such a session as "authenticated" (any
      // session object counts), so client code decides on `session?.user`,
      // matching getAuthSession() below.
      if (!isAllowedEmail(token?.email) || !token?.householdId) {
        return { expires: session.expires } as typeof session;
      }
      if (session?.user && token?.id) {
        session.user.id = token.id as string;
        session.user.householdId = token.householdId;
        session.user.name = token.name as string;
        session.user.email = token.email as string;
        session.user.image = token.image as string;
        session.user.role =
          (token.role as 'USER' | 'OWNER' | 'PARTNER') || 'USER';
      }
      return session;
    },
  },
  pages: {
    signIn: '/auth/signin',
    // next-auth 4 sends a refused sign-in to its own error page otherwise.
    error: '/auth/signin',
  },
};

/**
 * The signed-in user's session, or null. A session without `user.id` or
 * `user.householdId` counts as signed out: callers filter by
 * `householdId: session.user.householdId`, and Prisma reads
 * `householdId: undefined` as no filter, which would return every
 * household's rows. So does one whose email ALLOWED_EMAILS no longer lists
 * (revocation on the next request; an environment read, no database lookup).
 */
export const getAuthSession = async () => {
  const session = await getServerSession(authConfig);
  return session?.user?.id &&
    session.user.householdId &&
    isAllowedEmail(session.user.email)
    ? session
    : null;
};
