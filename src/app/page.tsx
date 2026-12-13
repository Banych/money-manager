import AuthRedirect from '@/components/auth-redirect';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  ChartPie,
  ChefHat,
  Receipt,
  ShoppingCart,
  Tags,
  Wallet,
} from 'lucide-react';
import Link from 'next/link';

export const dynamic = 'force-static';

/** Only what exists: add a feature here when it ships, not before. */
const FEATURES = [
  {
    icon: Wallet,
    iconClass: 'text-link',
    title: 'Financial Accounts',
    description: 'Manage your wallets, bank accounts, and cards',
  },
  {
    icon: Receipt,
    iconClass: 'text-income',
    title: 'Expenses & Income',
    description: 'Track your spending and income',
  },
  {
    icon: ChartPie,
    iconClass: 'text-link',
    title: 'Monthly Report',
    description: 'Spending and income by category, month by month',
  },
  {
    icon: ShoppingCart,
    iconClass: 'text-link',
    title: 'Shopping List',
    description: 'One list for the household, ticked off together in the shop',
  },
  {
    icon: ChefHat,
    iconClass: 'text-link',
    title: 'Recipes',
    description: 'Put a dish on the list in one go, scaled to the servings',
  },
  {
    icon: Tags,
    iconClass: 'text-link',
    title: 'Prices',
    description: 'Prices from your receipts show where things are cheaper',
  },
];

export default function Home() {
  return (
    <>
      <AuthRedirect />
      <div className="min-h-screen bg-background px-4 py-12 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <div className="mb-8 text-center">
            <h1 className="mb-4 text-4xl font-bold text-foreground">
              Money Manager App
            </h1>
            <p className="mb-8 text-lg text-muted-foreground">
              Take control of your finances with our comprehensive money
              management tools
            </p>
            {/* The page's one sign-in button: the cards below only describe
                (issue 221). The top bar has its own. */}
            <Button
              asChild
              size="lg"
              className="mb-8"
            >
              <Link href="/auth/signin">Get Started - Sign In</Link>
            </Button>
          </div>

          <div className="mb-8 grid gap-6 md:grid-cols-2">
            {FEATURES.map(({ icon: Icon, iconClass, title, description }) => (
              <Card key={title}>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Icon className={`h-5 w-5 ${iconClass}`} />
                    {title}
                  </CardTitle>
                  <CardDescription>{description}</CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
