'use client';
import {
  GoogleLogo,
  SignInLoading,
  SignInRedirecting,
} from '@/components/auth/signin-states';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { toSafeCallbackPath } from '@/lib/callback-url';
import { signInErrorMessage } from '@/lib/sign-in-error';
import { ChartPie, Shield, Wallet, ShoppingCart } from 'lucide-react';
import { signIn, useSession } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';

// Force static generation for faster CDN delivery
export const dynamic = 'force-static';

function SignInContent() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawCallbackUrl = searchParams.get('callbackUrl');
  const errorMessage = signInErrorMessage(searchParams.get('error'));
  const [isSigningIn, setIsSigningIn] = useState(false);

  useEffect(() => {
    // `session?.user`, not `status`: a revoked session is "authenticated"
    // without a user (see `authConfig.callbacks.session`).
    if (session?.user) {
      router.push(toSafeCallbackPath(rawCallbackUrl, window.location.origin));
    }
  }, [session, router, rawCallbackUrl]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    try {
      await signIn('google', {
        callbackUrl: toSafeCallbackPath(rawCallbackUrl, window.location.origin),
      });
    } catch (error) {
      setIsSigningIn(false);
      // Log error for debugging in development/staging
      if (process.env.NODE_ENV !== 'production') {
        console.error('Sign in error:', error);
      }
    }
  };

  if (status === 'loading') {
    return <SignInLoading />;
  }

  if (session?.user) {
    return <SignInRedirecting />;
  }

  return (
    <div className="min-h-screen bg-background px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-md">
        {/* Header */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary">
            <Wallet className="h-6 w-6 text-primary-foreground" />
          </div>
          <h1 className="mb-2 text-3xl font-bold text-foreground">
            Welcome Back
          </h1>
          <p className="text-muted-foreground">
            Sign in to manage your finances
          </p>
        </div>

        {/* Sign In Card */}
        <Card className="shadow-lg">
          <CardHeader className="text-center">
            <CardTitle>Sign In</CardTitle>
            <CardDescription>
              Continue with your Google account to access your financial
              dashboard
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {errorMessage && (
              <p
                role="alert"
                className="rounded-md bg-destructive p-3 text-center text-sm text-destructive-foreground"
              >
                {errorMessage}
              </p>
            )}
            <Button
              onClick={handleSignIn}
              className="h-12 w-full text-base"
              size="lg"
              disabled={isSigningIn}
            >
              {isSigningIn ? (
                <>
                  <div className="mr-3 h-4 w-4 animate-spin rounded-full border-b-2 border-primary-foreground"></div>
                  Signing in...
                </>
              ) : (
                <>
                  <GoogleLogo />
                  Continue with Google
                </>
              )}
            </Button>
          </CardContent>
        </Card>

        {/* Features */}
        <div className="mt-8 space-y-4">
          <div className="flex items-center space-x-3 text-muted-foreground">
            <Shield className="h-5 w-5 text-link" />
            <span className="text-sm">Secure authentication with Google</span>
          </div>
          <div className="flex items-center space-x-3 text-muted-foreground">
            <Wallet className="h-5 w-5 text-income" />
            <span className="text-sm">Manage multiple financial accounts</span>
          </div>
          <div className="flex items-center space-x-3 text-muted-foreground">
            <ChartPie className="h-5 w-5 text-link" />
            <span className="text-sm">Monthly report by category</span>
          </div>
          <div className="flex items-center space-x-3 text-muted-foreground">
            <ShoppingCart className="h-5 w-5 text-link" />
            <span className="text-sm">
              Shared shopping list and recipes, with prices from your receipts
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={<SignInLoading />}>
      <SignInContent />
    </Suspense>
  );
}
