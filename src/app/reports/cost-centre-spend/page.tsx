import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { formatDate, formatMoney, PAYMENT_STATUS_LABELS, STATUS_LABELS } from '@/lib/labels';
import { costCentreSpend, reportPeriod, type SpendRow } from '@/lib/reports';
import { filterParams } from '@/lib/columnFilters';
import ReportToolbar from '@/components/ReportToolbar';
import ReportHeaders from '@/components/ReportHeaders';

export const dynamic = 'force-dynamic';

// Amounts without a currency — it has its own column right after them.
const money = (n: number) => (n ? formatMoney(n, null) : '—');

// The cells of a summary or total row, in SPEND_SUMMARY_COLUMNS' order.
function SpendCells({ row }: { row: SpendRow }) {
  return (
    <>
      <td className="num">{row.requests}</td>
      <td className="num">{row.approved || '—'}</td>
      <td className="num">{row.inProgress || '—'}</td>
      <td className="num">{row.rejected || '—'}</td>
      <td className="num nowrap">{money(row.approvedAmount)}</td>
      <td className="num nowrap">{money(row.paidAmount)}</td>
      <td className="num nowrap">{money(row.inProgressAmount)}</td>
      <td className="mono">{row.currency}</td>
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
  const { byCostCentre, totals, requests, summaryHeaders, requestHeaders, chips } = await costCentreSpend(
    period,
    filterParams(params)
  );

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
      <ReportToolbar report="cost-centre-spend" from={period.from} to={period.to} chips={chips} />

      <section className="panel">
        <h2>By cost centre</h2>
        <table className="report-table">
          <thead>
            <ReportHeaders headers={summaryHeaders} />
          </thead>
          <tbody>
            {byCostCentre.length === 0 && (
              <tr>
                <td colSpan={9} className="empty-row">
                  No cost centres match.
                </td>
              </tr>
            )}
            {byCostCentre.map((row) => (
              <tr key={`${row.costCentre}-${row.currency}`}>
                <td>
                  {row.costCentre}
                  {row.owner !== '—' && <div className="muted small">{row.owner}</div>}
                </td>
                <SpendCells row={row} />
              </tr>
            ))}
            {totals.map((row) => (
              <tr key={`total-${row.currency}`} className="report-total">
                <td>Total</td>
                <SpendCells row={row} />
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h2>Requests</h2>
        <table className="report-table">
          <thead>
            <ReportHeaders headers={requestHeaders} />
          </thead>
          <tbody>
            {requests.length === 0 && (
              <tr>
                <td colSpan={11} className="empty-row">
                  No requests match.
                </td>
              </tr>
            )}
            {requests.map((r) => (
              <tr key={r.id}>
                <td className="mono">
                  <Link href={`/requests/${r.id}`}>#{r.number}</Link>
                </td>
                <td className="nowrap">{formatDate(r.submittedAt)}</td>
                <td>{r.costCentre}</td>
                <td>{r.requester}</td>
                <td>{r.vendor}</td>
                <td className="num nowrap">{formatMoney(r.amount, null)}</td>
                <td className="mono">{r.currency ?? '—'}</td>
                <td className="nowrap">
                  {STATUS_LABELS[r.status]}
                  {r.paymentStatus && <div className="muted small">{PAYMENT_STATUS_LABELS[r.paymentStatus]}</div>}
                </td>
                <td>{r.ownerApproval}</td>
                <td>
                  {r.finalApproval}
                  {r.approvedOn && <div className="muted small">{formatDate(r.approvedOn)}</div>}
                </td>
                <td>{r.payerEntity ?? 'Not set'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
