import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/labels';
import { filterChips, reportFilters, reportPeriod, VENDOR_CHANGES, vendorRegister } from '@/lib/reports';
import ReportToolbar from '@/components/ReportToolbar';
import ColumnFilter from '@/components/ColumnFilter';

export const dynamic = 'force-dynamic';

const CHANGE_CLASS: Record<string, string> = {
  'New vendor': 'change-new',
  'Bank details changed': 'change-bank',
  Verified: 'change-verified',
  'Second verification': 'change-verified',
};

export default async function VendorRegisterPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN']);
  const params = await searchParams;
  const period = reportPeriod({ from: params.from as string | undefined, to: params.to as string | undefined });
  const filters = reportFilters('vendor-register', params);
  const { rows, summary, options } = await vendorRegister(period, filters);
  const chips = await filterChips('vendor-register', filters);

  return (
    <>
      <p className="breadcrumb">
        <Link href="/reports">← All reports</Link>
      </p>
      <h1>Vendor Register</h1>
      <p className="lead">
        Every new vendor, bank-details change and verification in the period, newest first, with who did it and the
        request the bank details came from.
      </p>
      <ReportToolbar report="vendor-register" from={period.from} to={period.to} chips={chips} />

      <div className="report-stats">
        <div className="report-stat">
          <span className="report-stat-value">{summary.newVendors}</span>
          <span className="report-stat-label">New vendors</span>
        </div>
        <div className="report-stat">
          <span className="report-stat-value">{summary.changes}</span>
          <span className="report-stat-label">Bank details changed</span>
        </div>
        <div className="report-stat">
          <span className="report-stat-value">{summary.verifications}</span>
          <span className="report-stat-label">Verifications</span>
        </div>
        <Link href="/beneficiaries" className={summary.unverifiedNow ? 'report-stat warn' : 'report-stat'}>
          <span className="report-stat-value">{summary.unverifiedNow}</span>
          <span className="report-stat-label">Not verified now</span>
        </Link>
      </div>

      <section className="panel">
        <h2>Changes in the period</h2>
        <table className="report-table">
          <thead>
            <tr>
              <th>When</th>
              <th>
                <ColumnFilter label="Vendor" kind={{ type: 'text', param: 'q', placeholder: 'Vendor name contains…' }} />
              </th>
              <th>
                <ColumnFilter
                  label="Change"
                  kind={{ type: 'select', param: 'change', options: VENDOR_CHANGES.map((c) => ({ value: c, label: c })) }}
                />
              </th>
              <th>Bank details</th>
              <th>
                <ColumnFilter
                  label="By"
                  kind={{ type: 'select', param: 'by', options: options.by.map((n) => ({ value: n, label: n })) }}
                />
              </th>
              <th>Evidence</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={6} className="empty-row">
                  No vendor changes match.
                </td>
              </tr>
            )}
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="nowrap">{formatDateTime(r.at)}</td>
                <td>{r.vendor}</td>
                <td>
                  <span className={`change-pill ${CHANGE_CLASS[r.change]}`}>{r.change}</span>
                </td>
                <td className="mono">
                  {r.details}
                  {r.previous && <div className="muted small">was: {r.previous}</div>}
                </td>
                <td>{r.by}</td>
                <td>
                  {r.evidence ? (
                    <Link href={`/requests/${r.evidence.requestId}`}>
                      Request #{r.evidence.number}
                      {r.evidence.fileName && <div className="muted small">{r.evidence.fileName}</div>}
                    </Link>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
