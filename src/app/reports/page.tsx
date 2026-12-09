import Link from 'next/link';
import { requireRole } from '@/lib/auth';

export const dynamic = 'force-dynamic';

// The reports index. Three of the design doc's standing reports (§10) are
// built in this demo; the rest aren't (see src/lib/reports.ts).
export default async function ReportsPage() {
  await requireRole(['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN']);

  return (
    <>
      <h1>Reports</h1>
      <p className="lead">Standing reports built from the portal&rsquo;s own records. Each covers a period you choose.</p>
      <div className="report-cards">
        <Link href="/reports/approval-performance" className="report-card">
          <span className="report-card-title">Approval Performance</span>
          <span className="report-card-text">
            How long requests spend at each stage — owner approval, FC review, CFO decision and payment — how many were
            approved, returned or rejected, what is waiting now, and how fast each approver decides.
          </span>
        </Link>
        <Link href="/reports/cost-centre-spend" className="report-card">
          <span className="report-card-title">Cost Centre Spend</span>
          <span className="report-card-text">
            What each cost centre asked for in the period — approved, paid, still in approval or rejected, per currency —
            and for every request who raised it and who approved it.
          </span>
        </Link>
        <Link href="/reports/vendor-register" className="report-card">
          <span className="report-card-title">Vendor Register</span>
          <span className="report-card-text">
            Every new vendor, bank-details change and verification in the period — who did it, when, and which request
            the details came from.
          </span>
        </Link>
      </div>
    </>
  );
}
