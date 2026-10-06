import type { Metadata } from 'next';
import { Public_Sans, JetBrains_Mono } from 'next/font/google';
import Link from 'next/link';
import ProvectusLogo from '@/components/ProvectusLogo';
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
            <nav className="sidebar-nav">
              <Link href="/" className="nav-item active">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M4 12h16M4 6h10M4 18h10" stroke="currentColor" strokeWidth="2" />
                </svg>
                Requests
              </Link>
              <Link href="/bank-export-templates" className="nav-item">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <rect x="4" y="5" width="16" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M4 9.5h16M8 13h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                Export Templates
              </Link>
              <Link href="/cost-centres" className="nav-item">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M4 20V10l8-6 8 6v10" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                  <path d="M9 20v-6h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                </svg>
                Cost Centres
              </Link>
              <Link href="/routing-config" className="nav-item">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M4 7h10M17 7h3M4 17h3M10 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  <circle cx="14" cy="7" r="2" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="7" cy="17" r="2" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                Thresholds
              </Link>
              <Link href="/mandates" className="nav-item">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M4 12h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                  <path d="M8 6l-4 6 4 6M16 6l4 6-4 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                Mandates
              </Link>
              <Link href="/delegations" className="nav-item">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <circle cx="7" cy="7" r="3" stroke="currentColor" strokeWidth="1.6" />
                  <circle cx="17" cy="17" r="3" stroke="currentColor" strokeWidth="1.6" />
                  <path d="M9.5 9.5l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
                Delegation
              </Link>
              <span className="nav-item disabled" aria-disabled="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" stroke="currentColor" strokeWidth="1.6" />
                </svg>
                Beneficiaries
                <span className="nav-soon">Soon</span>
              </span>
              <span className="nav-item disabled" aria-disabled="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M5 19V9M12 19V5M19 19v-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                Reports
                <span className="nav-soon">Soon</span>
              </span>
              <span className="nav-item disabled" aria-disabled="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.6" />
                  <path
                    d="M19 12a7 7 0 00-.2-1.6l2-1.4-1.5-2.6-2.3.8a7 7 0 00-1.4-.8L15.2 4h-3l-.4 2.4a7 7 0 00-1.4.8l-2.3-.8L6.6 9l2 1.4a7 7 0 000 3.2l-2 1.4 1.5 2.6 2.3-.8c.4.3.9.6 1.4.8l.4 2.4h3l.4-2.4c.5-.2 1-.5 1.4-.8l2.3.8 1.5-2.6-2-1.4c.1-.5.2-1 .2-1.6z"
                    stroke="currentColor"
                    strokeWidth="1.3"
                  />
                </svg>
                Settings
                <span className="nav-soon">Soon</span>
              </span>
            </nav>
          </aside>
          <div className="shell-main">
            <main className="content">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}
