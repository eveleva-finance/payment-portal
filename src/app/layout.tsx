import type { Metadata } from 'next';
import Link from 'next/link';
import { Public_Sans, JetBrains_Mono } from 'next/font/google';
import ProvectusLogo from '@/components/ProvectusLogo';
import SidebarNav from '@/components/SidebarNav';
import SignedInAs from '@/components/SignedInAs';
import { getMyTasks } from '@/lib/myTasks';
import { getCurrentUser } from '@/lib/auth';
import { canManageRoutingConfig, canViewPayerEntities, canViewReports } from '@/lib/permissions';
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

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const tasks = user ? await getMyTasks(user) : null;

  return (
    <html lang="en" className={`${publicSans.variable} ${jetbrainsMono.variable}`}>
      <body>
        {user ? (
          <div className="shell">
            <aside className="sidebar">
              <Link href="/" className="sidebar-logo" aria-label="Payment Requests — home">
                <ProvectusLogo className="sidebar-logo-mark" />
              </Link>
              <SidebarNav
                showSuperAdminLinks={user.role === 'SUPER_ADMIN'}
                showReportsLink={canViewReports(user)}
                showThresholdsLink={canManageRoutingConfig(user)}
                showPayerEntitiesLink={canViewPayerEntities(user)}
                requestsWaiting={tasks?.requestIds.length ?? 0}
                mandatesWaiting={tasks?.mandatesToSignOff ?? 0}
              />
              <SignedInAs name={user.name} role={user.role} />
            </aside>
            <div className="shell-main">
              <main className="content">{children}</main>
            </div>
          </div>
        ) : (
          children
        )}
      </body>
    </html>
  );
}
