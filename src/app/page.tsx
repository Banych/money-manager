import AuthRedirect from '@/components/auth-redirect';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ChartPie, Receipt, ShoppingCart, Wallet } from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'force-static';

export default function Home() {
  return (
    <>
      <AuthRedirect />
      <div className="min-h-screen bg-gradient-to-br from-blue-50 to-purple-50 px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="mb-8 text-center">
            <h1 className="mb-4 text-4xl font-bold text-gray-900">
              Money Manager App
            </h1>
            <p className="mb-8 text-lg text-gray-600">
              Take control of your finances with our comprehensive money
              management tools
            </p>
            <Button
              asChild
              size="lg"
              className="mb-8"
            >
              <Link href="/auth/signin">Get Started - Sign In</Link>
            </Button>
          </div>

          <div className="mb-8 grid gap-6 md:grid-cols-2">
            <Card className="transition-shadow hover:shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-blue-600" />
                  Financial Accounts
                </CardTitle>
                <CardDescription>
                  Manage your wallets, bank accounts, and cards
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  asChild
                  className="w-full"
                  variant="outline"
                >
                  <Link href="/auth/signin">Sign In to Access</Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="transition-shadow hover:shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Receipt className="h-5 w-5 text-green-600" />
                  Expenses & Income
                </CardTitle>
                <CardDescription>
                  Track your spending and income
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  asChild
                  className="w-full"
                  variant="outline"
                >
                  <Link href="/auth/signin">Sign In to Access</Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="transition-shadow hover:shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ChartPie className="h-5 w-5 text-purple-600" />
                  Monthly Report
                </CardTitle>
                <CardDescription>
                  Spending and income by category, month by month
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  asChild
                  className="w-full"
                  variant="outline"
                >
                  <Link href="/auth/signin">Sign In to Access</Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="transition-shadow hover:shadow-lg">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ShoppingCart className="h-5 w-5 text-orange-600" />
                  Shopping List
                </CardTitle>
                <CardDescription>
                  One list for the household; prices from your receipts show
                  where things are cheaper
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button
                  asChild
                  className="w-full"
                  variant="outline"
                >
                  <Link href="/auth/signin">Sign In to Access</Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
