import { prisma } from '@/lib/db';
import { listMandates } from '@/lib/mandateMatch';
import { formatMoney, formatDate, formatDateTime } from '@/lib/labels';
import MandateForm from '@/components/MandateForm';
import MandateStatusAction from '@/components/MandateStatusAction';

export const dynamic = 'force-dynamic';

export default async function MandatesPage() {
  const [mandates, activeCostCentres] = await Promise.all([
    listMandates(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
  ]);

  return (
    <>
      <h1>Mandates</h1>
      <p className="lead">
        §5&apos;s standing CFO + budget-owner pre-approval for recurring payments (§3 <code>payment_mandates</code>) —
        a matching draw within tolerance skips Owner Approval entirely and goes straight to FC Review. A draw outside
        tolerance, or against a suspended mandate, takes the ordinary chain but always reaches the CFO (see the
        &quot;Mandate deviation&quot; reason on CFO Decision).
      </p>

      <section className="panel panel-form">
        <h2>Create a mandate</h2>
        <MandateForm
          costCentres={activeCostCentres.map((cc) => ({ id: cc.id, name: cc.name, ownerName: cc.ownerName }))}
        />
      </section>

      <section className="panel">
        <h2>All mandates</h2>
        {mandates.length === 0 ? (
          <div className="empty-state">No mandates yet — create one above.</div>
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
                    {m.ownerApprovedBy} / {m.cfoApprovedBy}
                    <br />
                    {formatDateTime(m.ownerApprovedAt)}
                  </td>
                  <td>
                    <span className={`status-pill ${m.status === 'ACTIVE' ? 'status-APPROVED' : 'status-REJECTED'}`}>
                      {m.status === 'ACTIVE' ? 'Active' : 'Suspended'}
                    </span>
                  </td>
                  <td>
                    <MandateStatusAction mandateId={m.id} status={m.status} />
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
