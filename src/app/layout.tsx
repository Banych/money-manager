import { ChangeCounter } from '@/components/home/refresh-on-change';
import MobileNav from '@/components/mobile-nav';
import Navigation from '@/components/navigation';
import Providers from '@/components/providers/';
import ShoppingQueueSync from '@/components/shopping/shopping-queue-sync';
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
});

export const metadata: Metadata = {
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
    url: 'https://money-manager.example.com',
    siteName: 'Money Manager',
    images: [
      {
        url: 'https://money-manager.example.com/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Money Manager Open Graph Image',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Money Manager',
    description: 'A simple money management app',
    creator: '@Banych',
    images: [
      {
        url: 'https://money-manager.example.com/twitter-image.png',
        width: 1200,
        height: 630,
        alt: 'Money Manager Twitter Image',
      },
    ],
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
    <html lang="en">
      <body className={`${archivo.variable} font-sans antialiased`}>
        <Providers>
          <Navigation />
          <ShoppingQueueSync />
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
