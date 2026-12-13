import { ChangeCounter } from '@/components/home/refresh-on-change';
import MobileNav from '@/components/mobile-nav';
import Navigation from '@/components/navigation';
import Providers from '@/components/providers/';
import ShoppingQueueSync from '@/components/shopping/shopping-queue-sync';
import EntryQueueSync from '@/components/transactions/entry-queue-sync';
import TimeZoneSync from '@/components/time-zone-sync';
import { APP_ICON_BACKGROUND } from '@/lib/app-icon';
import type { Metadata, Viewport } from 'next';
import { Archivo } from 'next/font/google';
import { Toaster } from 'sonner';
import './globals.css';

const archivo = Archivo({
  variable: '--font-archivo',
  subsets: ['latin', 'latin-ext'],
  axes: ['wdth'],
  // Before Archivo arrives the text is drawn in "Archivo Fallback", which
  // is local("Arial"): phones without Arial (Android) then fell through to
  // the browser's default serif. A generic sans-serif ends the list.
  fallback: ['system-ui', 'sans-serif'],
});

export const metadata: Metadata = {
  // The public production domain (previews sit behind Vercel's login).
  metadataBase: new URL('https://money-manager-simple.vercel.app'),
  title: 'Money Manager',
  description: 'A simple money management app',
  keywords: 'money, management, finance, budget, expenses',
  authors: [
    {
      name: 'Vladislav Banykin',
      url: 'https://github.com/Banych',
    },
  ],
  creator: 'Vladislav Banykin',
  openGraph: {
    title: 'Money Manager',
    description: 'A simple money management app',
    url: '/',
    siteName: 'Money Manager',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary',
    title: 'Money Manager',
    description: 'A simple money management app',
    creator: '@Banych',
  },
  // No `icons` here: it would replace the file-based ones (favicon.ico,
  // icon.tsx, apple-icon.tsx), dropping the apple-touch-icon link.
  // The iPhone's home-screen title and status bar. Opening without Safari's
  // bars comes from the manifest's display: standalone; Next 15.5 writes
  // `capable` as mobile-web-app-capable, not the apple- prefixed tag.
  appleWebApp: {
    capable: true,
    title: 'Money',
    statusBarStyle: 'default',
  },
};

// The browser bar: cobalt in light mode, the dark ground in dark mode.
export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: APP_ICON_BACKGROUND },
    { media: '(prefers-color-scheme: dark)', color: '#111318' },
  ],
};

export default function RootLayout({
  children,
  newAccountModal,
  newTransactionModal,
  editTransactionModal,
  editAccountModal,
}: Readonly<{
  children: React.ReactNode;
  newAccountModal: React.ReactNode;
  newTransactionModal: React.ReactNode;
  editTransactionModal: React.ReactNode;
  editAccountModal: React.ReactNode;
}>) {
  return (
    // The font variable sits on <html>, where Tailwind's base font-family
    // reads it too (on <body> it left the root's own font undefined).
    <html
      lang="en"
      className={archivo.variable}
    >
      <body className="font-sans antialiased">
        <Providers>
          <Navigation />
          <ShoppingQueueSync />
          <EntryQueueSync />
          <ChangeCounter />
          <TimeZoneSync />
          {children}
          <MobileNav />
          {newAccountModal}
          {newTransactionModal}
          {editTransactionModal}
          {editAccountModal}
        </Providers>
        {/* Clear of the phone's bottom bar (mobile-nav.tsx). */}
        <Toaster
          theme="system"
          position="bottom-right"
          mobileOffset={{ bottom: 88 }}
        />
      </body>
    </html>
  );
}
