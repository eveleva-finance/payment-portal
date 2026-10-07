import type { Metadata } from 'next';
import { Public_Sans, JetBrains_Mono } from 'next/font/google';
import ProvectusLogo from '@/components/ProvectusLogo';
import SidebarNav from '@/components/SidebarNav';
import './globals.css';

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--font-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Payment Request Portal — demo',
  description: 'Phase 1 demo: invoice upload, field extraction, confirmation, statuses through Approved',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${publicSans.variable} ${jetbrainsMono.variable}`}>
      <body>
        <div className="shell">
          <aside className="sidebar">
            <div className="sidebar-logo">
              <ProvectusLogo className="sidebar-logo-mark" />
            </div>
            <SidebarNav />
          </aside>
          <div className="shell-main">
            <main className="content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
