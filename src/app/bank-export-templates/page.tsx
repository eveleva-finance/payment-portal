import { prisma } from '@/lib/db';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

interface ColumnSpecRow {
  column: string;
  source: string;
  transform?: string;
  maxLength?: number;
}

export default async function BankExportTemplatesPage() {
  await requireRole('SUPER_ADMIN');
  const templates = await prisma.bankExportTemplate.findMany({
    orderBy: [{ country: 'asc' }, { bank: 'asc' }],
  });

  return (
    <>
      <h1>Bank Export Templates</h1>
      <p className="lead">
        Reference only — one row per bank and file format. Nothing uses these yet: exporting payment files to a
        bank comes later.
      </p>

      {templates.length === 0 ? (
        <div className="empty-state">
          No templates seeded yet — run <code className="mono">npm run seed:bank-templates</code>.
        </div>
      ) : (
        templates.map((t) => (
          <section className="panel" key={t.id}>
            <h2>
              {t.bank} <span className="muted">· {t.country} · {t.format.toUpperCase()}</span>
              {!t.active && <span className="status-pill status-REJECTED ml-sm">Inactive</span>}
            </h2>
            <p className="hint">
              {t.delimiter && (
                <>
                  Delimiter <span className="mono">&quot;{t.delimiter}&quot;</span> ·{' '}
                </>
              )}
              {t.dateFormat && (
                <>
                  Date format <span className="mono">{t.dateFormat}</span> ·{' '}
                </>
              )}
              {t.decimalSeparator && (
                <>
                  Decimal separator <span className="mono">&quot;{t.decimalSeparator}&quot;</span>
                </>
              )}
            </p>
            <table>
              <thead>
                <tr>
                  <th>Column</th>
                  <th>Source field</th>
                  <th>Transform</th>
                  <th>Max length</th>
                </tr>
              </thead>
              <tbody>
                {(t.columnSpec as unknown as ColumnSpecRow[]).map((c, i) => (
                  <tr key={i}>
                    <td>{c.column}</td>
                    <td className="mono">{c.source}</td>
                    <td className="muted">{c.transform ?? '—'}</td>
                    <td className="muted">{c.maxLength ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))
      )}
    </>
  );
}
