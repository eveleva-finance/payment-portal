import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { formatDate, formatMoney, PAYMENT_STATUS_LABELS, STATUS_LABELS } from '@/lib/labels';
import { costCentreSpend, reportFilterOptions, reportFilters, reportPeriod, type SpendRow } from '@/lib/reports';
import ReportFilters from '@/components/ReportFilters';

export const dynamic = 'force-dynamic';

const money = (n: number, currency: string) => (n ? formatMoney(n, currency === '—' ? null : currency) : '—');

function SpendCells({ row }: { row: SpendRow }) {
  return (
    <>
      <td className="num">{row.requests}</td>
      <td className="num">{row.approved || '—'}</td>
      <td className="num nowrap">{money(row.approvedAmount, row.currency)}</td>
      <td className="num nowrap">{money(row.paidAmount, row.currency)}</td>
      <td className="num">{row.inProgress || '—'}</td>
      <td className="num nowrap">{money(row.inProgressAmount, row.currency)}</td>
      <td className="num">{row.rejected || '—'}</td>
    </>
  );
}

export default async function CostCentreSpendPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN']);
  const params = await searchParams;
  const period = reportPeriod({ from: params.from as string | undefined, to: params.to as string | undefined });
  const filters = reportFilters(params);
  const { byCostCentre, totals, requests } = await costCentreSpend(period, filters);
  const options = await reportFilterOptions();

  return (
    <>
      <p className="breadcrumb">
        <Link href="/reports">← All reports</Link>
      </p>
      <h1>Cost Centre Spend</h1>
      <p className="lead">
        Requests submitted in the period, by cost centre: what was approved and paid, what is still in approval, and
        what was rejected. Amounts are per currency — they are never added across currencies.
      </p>
      <ReportFilters report="cost-centre-spend" from={period.from} to={period.to} initial={filters} options={options} />

      <section className="panel">
        <h2>By cost centre</h2>
        {byCostCentre.length === 0 ? (
          <div className="empty-state">No requests submitted in this period.</div>
        ) : (
          <table className="report-table">
            <thead>
              <tr>
                <th>Cost centre</th>
                <th>Currency</th>
                <th className="num">Requests</th>
                <th className="num">Approved</th>
                <th className="num">Approved amount</th>
                <th className="num">Of which paid</th>
                <th className="num">In approval</th>
                <th className="num">In approval amount</th>
                <th className="num">Rejected</th>
              </tr>
            </thead>
            <tbody>
              {byCostCentre.map((row) => (
                <tr key={`${row.costCentre}-${row.currency}`}>
                  <td>
                    {row.costCentre}
                    {row.owner !== '—' && <div className="muted small">{row.owner}</div>}
                  </td>
                  <td className="mono">{row.currency}</td>
                  <SpendCells row={row} />
                </tr>
              ))}
              {totals.map((row) => (
                <tr key={`total-${row.currency}`} className="report-total">
                  <td>Total</td>
                  <td className="mono">{row.currency}</td>
                  <SpendCells row={row} />
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className="panel">
        <h2>Requests</h2>
        {requests.length === 0 ? (
          <div className="empty-state">No requests submitted in this period.</div>
        ) : (
          <table className="report-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Submitted</th>
                <th>Cost centre</th>
                <th>Requester</th>
                <th>Vendor</th>
                <th className="num">Amount</th>
                <th>Status</th>
                <th>Budget owner approval</th>
                <th>Final approval</th>
                <th>Payer entity</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <tr key={r.id}>
                  <td className="mono">
                    <Link href={`/requests/${r.id}`}>#{r.number}</Link>
                  </td>
                  <td className="nowrap">{formatDate(r.submittedAt)}</td>
                  <td>{r.costCentre}</td>
                  <td>{r.requester}</td>
                  <td>{r.vendor}</td>
                  <td className="num nowrap">{formatMoney(r.amount, r.currency)}</td>
                  <td className="nowrap">
                    {STATUS_LABELS[r.status]}
                    {r.paymentStatus && <div className="muted small">{PAYMENT_STATUS_LABELS[r.paymentStatus]}</div>}
                  </td>
                  <td>{r.ownerApproval}</td>
                  <td>
                    {r.finalApproval}
                    {r.approvedOn && <div className="muted small">{formatDate(r.approvedOn)}</div>}
                  </td>
                  <td>{r.payerEntity ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
