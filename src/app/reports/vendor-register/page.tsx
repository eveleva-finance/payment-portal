import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { formatDateTime } from '@/lib/labels';
import { reportFilterOptions, reportFilters, reportPeriod, vendorRegister } from '@/lib/reports';
import ReportFilters from '@/components/ReportFilters';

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
  const filters = reportFilters(params);
  const { rows, summary } = await vendorRegister(period, filters);
  const options = await reportFilterOptions();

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
      <ReportFilters
        report="vendor-register"
        from={period.from}
        to={period.to}
        initial={filters}
        options={options}
        vendorOnly
      />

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
        {rows.length === 0 ? (
          <div className="empty-state">No vendor changes in this period.</div>
        ) : (
          <table className="report-table">
            <thead>
              <tr>
                <th>When</th>
                <th>Vendor</th>
                <th>Change</th>
                <th>Bank details</th>
                <th>By</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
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
        )}
      </section>
    </>
  );
}
