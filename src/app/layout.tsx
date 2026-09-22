import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Payment Request Portal — демо',
  description: 'Демо Фазы 1: загрузка счёта, извлечение полей, подтверждение, статусы до Approved',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <div className="shell">
          <header className="topbar">
            <a href="/" className="brand">
              Payment Request Portal <span className="badge">демо · Фаза 1</span>
            </a>
          </header>
          <main className="content">{children}</main>
        </div>
      </body>
    </html>
  );
}
