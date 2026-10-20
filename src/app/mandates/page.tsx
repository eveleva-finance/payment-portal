import { prisma } from '@/lib/db';
import { listMandates } from '@/lib/mandateMatch';
import { formatMoney, formatDate, formatDateTime } from '@/lib/labels';
import MandateCreateModal from '@/components/MandateCreateModal';
import MandateStatusAction from '@/components/MandateStatusAction';
import { requireUser } from '@/lib/auth';
import { ownerApprovalRight, canActAsCfo } from '@/lib/permissions';

export const dynamic = 'force-dynamic';

const STATUS_PILL = {
  PENDING_CFO: { label: 'Waiting for CFO', className: 'status-CFO_DECISION' },
  ACTIVE: { label: 'Active', className: 'status-APPROVED' },
  SUSPENDED: { label: 'Suspended', className: 'status-REJECTED' },
} as const;

export default async function MandatesPage() {
  const me = await requireUser();
  const [mandates, activeCostCentres, isCfo] = await Promise.all([
    listMandates(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    canActAsCfo(me),
  ]);
  // A mandate is created by the budget owner of its cost centre (or their
  // delegate) — offer only the cost centres this user may sign for.
  const ownCostCentres = [];
  for (const cc of activeCostCentres) {
    if ((await ownerApprovalRight(me, cc)).allowed) ownCostCentres.push(cc);
  }

  return (
    <>
      <h1>Mandates</h1>
      <p className="lead">
        §5&apos;s standing CFO + budget-owner pre-approval for recurring payments (§3 <code>payment_mandates</code>) —
        a matching draw within tolerance skips Owner Approval entirely and goes straight to FC Review. A draw outside
        tolerance, or against a suspended mandate, takes the ordinary chain but always reaches the CFO (see the
        &quot;Mandate deviation&quot; reason on CFO Decision).
      </p>

      <section className="panel">
        <div className="panel-head">
          <h2>All mandates</h2>
          {ownCostCentres.length ? (
            <MandateCreateModal
              costCentres={ownCostCentres.map((cc) => ({ id: cc.id, name: cc.name, ownerName: cc.ownerName }))}
            />
          ) : (
            <span className="hint">Only a cost centre&apos;s budget owner (or their delegate) can create one.</span>
          )}
        </div>
        {mandates.length === 0 ? (
          <div className="empty-state">No mandates yet — create one.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Vendor</th>
                <th>Amount</th>
                <th>Tolerance</th>
                <th>Periodicity</th>
                <th>Max/period</th>
                <th>Cost centre</th>
                <th>Valid</th>
                <th>Signed off</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {mandates.map((m) => (
                <tr key={m.id}>
                  <td>{m.name}</td>
                  <td>{m.beneficiary.vendorName}</td>
                  <td className="mono">{formatMoney(m.amount.toString(), m.currency)}</td>
                  <td>±{m.tolerancePct.toString()}%</td>
                  <td>{m.periodicity}</td>
                  <td>{m.maxDrawsPerPeriod}</td>
                  <td>{m.costCentre.name}</td>
                  <td className="muted">
                    {formatDate(m.validFrom)} – {formatDate(m.validTo)}
                  </td>
                  <td className="muted">
                    {m.ownerApprovedBy} / {m.cfoApprovedBy ?? '—'}
                    <br />
                    {formatDateTime(m.ownerApprovedAt)}
                  </td>
                  <td>
                    <span className={`status-pill ${STATUS_PILL[m.status].className}`}>{STATUS_PILL[m.status].label}</span>
                  </td>
                  <td>{isCfo && <MandateStatusAction mandateId={m.id} status={m.status} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
