import { prisma } from '@/lib/db';
import { listMandates } from '@/lib/mandateMatch';
import { formatMoney, formatDate, formatDateTime, ownerOf } from '@/lib/labels';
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

const PERIODICITY = {
  MONTHLY: 'Monthly',
  QUARTERLY: 'Quarterly',
  SEMIANNUAL: 'Semiannual',
  ANNUAL: 'Annual',
} as const;

export default async function MandatesPage() {
  const me = await requireUser();
  const [mandates, activeCostCentres, isCfo, beneficiaries] = await Promise.all([
    listMandates(),
    prisma.costCentre.findMany({ where: { active: true }, orderBy: { name: 'asc' } }),
    canActAsCfo(me),
    // The vendors a mandate can be created for — current bank details only.
    prisma.beneficiary.findMany({
      where: { active: true },
      orderBy: { vendorName: 'asc' },
      select: { vendorName: true, verified: true, iban: true, accountNumber: true },
    }),
  ]);
  const vendors = beneficiaries.map((b) => ({
    name: b.vendorName,
    verified: b.verified,
    bankTail: b.iban ? `IBAN …${b.iban.slice(-4)}` : b.accountNumber ? `Acct …${b.accountNumber.slice(-4)}` : null,
  }));
  // A mandate is created by the budget owner of its cost centre (or their
  // delegate) — offer only the cost centres this user may sign for.
  const ownCostCentres = [];
  for (const cc of activeCostCentres) {
    if ((await ownerApprovalRight(me, cc)).allowed) ownCostCentres.push(cc);
  }

  // For the CFO, the mandates waiting for their sign-off come first.
  const rows = isCfo
    ? [...mandates].sort((a, b) => Number(b.status === 'PENDING_CFO') - Number(a.status === 'PENDING_CFO'))
    : mandates;

  return (
    <>
      <h1>Mandates</h1>
      <p className="lead">
        A standing approval for a recurring payment, signed by the budget owner and the CFO. An invoice that matches
        it skips the budget owner and goes straight to FC Review. One that doesn&apos;t match (different amount, or
        the mandate is suspended) takes the normal route and always ends with the CFO.
      </p>

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All mandates</h2>
          {ownCostCentres.length ? (
            <MandateCreateModal
              costCentres={ownCostCentres.map((cc) => ({ id: cc.id, name: cc.name, ownerName: ownerOf(cc) }))}
              vendors={vendors}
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
                <th className="amount-col">Amount</th>
                <th>Currency</th>
                <th>Rules</th>
                <th>Cost centre</th>
                <th>Valid</th>
                <th>Signed off</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className={isCfo && m.status === 'PENDING_CFO' ? 'needs-action' : undefined}>
                  <td>{m.name}</td>
                  <td>{m.beneficiary.vendorName}</td>
                  <td className="mono amount-col">{formatMoney(m.amount.toString(), null)}</td>
                  <td className="mono">{m.currency}</td>
                  <td>
                    {PERIODICITY[m.periodicity]}, max {m.maxDrawsPerPeriod}
                    <div className="hint">±{m.tolerancePct.toString()}% tolerance</div>
                  </td>
                  <td>{m.costCentre.name}</td>
                  <td className="muted nowrap">
                    {formatDate(m.validFrom)} –
                    <br />
                    {formatDate(m.validTo)}
                  </td>
                  <td className="muted">
                    <span title={formatDateTime(m.ownerApprovedAt)}>Owner: {m.ownerApprovedBy}</span>
                    <br />
                    <span title={m.cfoApprovedAt ? formatDateTime(m.cfoApprovedAt) : undefined}>
                      CFO: {m.cfoApprovedBy ?? '—'}
                    </span>
                  </td>
                  <td>
                    <span className={`status-pill ${STATUS_PILL[m.status].className}`}>{STATUS_PILL[m.status].label}</span>
                    {isCfo && (
                      <div className="mt-sm">
                        <MandateStatusAction mandateId={m.id} status={m.status} />
                      </div>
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
