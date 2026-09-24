import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Payment Request Portal — demo',
  description: 'Phase 1 demo: invoice upload, field extraction, confirmation, statuses through Approved',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <header className="topbar">
            <a href="/" className="brand">
              Payment Request Portal <span className="badge">demo · Phase 1</span>
            </a>
          </header>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
