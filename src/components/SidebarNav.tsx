'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// The request list lives at "/" but its detail pages live at "/requests/:id" —
// treat both as the "Requests" nav item for active-state purposes.
function navClass(pathname: string, href: string): string {
  const active =
    href === '/' ? pathname === '/' || pathname.startsWith('/requests') : pathname === href || pathname.startsWith(`${href}/`);
  return active ? 'nav-item active' : 'nav-item';
}

// How many items wait on the signed-in user (src/lib/myTasks.ts).
function Waiting({ count, what }: { count: number; what: string }) {
  if (!count) return null;
  return (
    <span className="nav-badge" title={`${count} ${what} waiting for you`}>
      {count}
    </span>
  );
}

export default function SidebarNav({
  showSuperAdminLinks,
  showReportsLink,
  showThresholdsLink,
  showPayerEntitiesLink,
  requestsWaiting,
  mandatesWaiting,
}: {
  showSuperAdminLinks: boolean; // Users, Cost Centres, Export Templates
  showReportsLink: boolean;
  showThresholdsLink: boolean; // CEO, CFO, Super Admin
  showPayerEntitiesLink: boolean; // Super Admin, FC, Payment Officer
  requestsWaiting: number;
  mandatesWaiting: number;
}) {
  const pathname = usePathname();
  return (
    <nav className="sidebar-nav">
      <Link href="/" className={navClass(pathname, '/')}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
          <path d="M4 12h16M4 6h10M4 18h10" stroke="currentColor" strokeWidth="2" />
        </svg>
        Requests
        <Waiting count={requestsWaiting} what={requestsWaiting === 1 ? 'request' : 'requests'} />
      </Link>
      {showSuperAdminLinks && (
        <>
          <Link href="/bank-export-templates" className={navClass(pathname, '/bank-export-templates')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <rect x="4" y="5" width="16" height="14" rx="1.5" stroke="currentColor" strokeWidth="1.6" />
              <path d="M4 9.5h16M8 13h3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
            Export Templates
          </Link>
          <Link href="/cost-centres" className={navClass(pathname, '/cost-centres')}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <path d="M4 20V10l8-6 8 6v10" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M9 20v-6h6v6" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
            Cost Centres
          </Link>
        </>
      )}
      {showPayerEntitiesLink && (
        <Link href="/payer-entities" className={navClass(pathname, '/payer-entities')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path d="M4 20V8l8-4 8 4v12" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M3 20h18M8 11v6M12 11v6M16 11v6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Payer Entities
        </Link>
      )}
      {showThresholdsLink && (
        <Link href="/routing-config" className={navClass(pathname, '/routing-config')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path d="M4 7h10M17 7h3M4 17h3M10 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            <circle cx="14" cy="7" r="2" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="7" cy="17" r="2" stroke="currentColor" strokeWidth="1.8" />
          </svg>
          Thresholds
        </Link>
      )}
      <Link href="/mandates" className={navClass(pathname, '/mandates')}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
          <path d="M4 12h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M8 6l-4 6 4 6M16 6l4 6-4 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Mandates
        <Waiting count={mandatesWaiting} what={mandatesWaiting === 1 ? 'mandate' : 'mandates'} />
      </Link>
      <Link href="/delegations" className={navClass(pathname, '/delegations')}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
          <circle cx="7" cy="7" r="3" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="17" cy="17" r="3" stroke="currentColor" strokeWidth="1.6" />
          <path d="M9.5 9.5l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        Delegation
      </Link>
      {showSuperAdminLinks && (
        <Link href="/users" className={navClass(pathname, '/users')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <circle cx="9" cy="8" r="3" stroke="currentColor" strokeWidth="1.6" />
            <path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M16 7.5c1.4.3 2.5 1.4 2.5 3s-1.1 2.7-2.5 3M18.5 19c-.5-2-1.6-3.3-3-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
          Users
        </Link>
      )}
      <Link href="/beneficiaries" className={navClass(pathname, '/beneficiaries')}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
          <path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7l8-4z" stroke="currentColor" strokeWidth="1.6" />
        </svg>
        Beneficiaries
      </Link>
      {showReportsLink && (
        <Link href="/reports" className={navClass(pathname, '/reports')}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path d="M5 19V9M12 19V5M19 19v-7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          Reports
        </Link>
      )}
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
  );
}
