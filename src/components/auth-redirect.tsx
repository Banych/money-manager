'use client';

import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function AuthRedirect() {
  const { data: session } = useSession();
  const router = useRouter();

  useEffect(() => {
    // Not `status === 'authenticated'`: a revoked session is "authenticated"
    // without a user, and /dashboard would send it back here (a loop).
    if (session?.user) {
      router.push('/dashboard');
    }
  }, [session, router]);

  return null;
}
