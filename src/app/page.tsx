import Link from 'next/link';
import { prisma } from '@/lib/db';
import { STATUS_LABELS, formatMoney, formatDateTime } from '@/lib/labels';
import NewRequestModal from '@/components/NewRequestModal';
import NoInvoiceModal from '@/components/NoInvoiceModal';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const requests = await prisma.paymentRequest.findMany({ orderBy: { number: 'desc' } });

  return (
    <>
      <h1>Payment Requests</h1>
      <p className="lead">
        Phase 1 demo: upload a PDF invoice → fields auto-fill → review and confirm → statuses through Approved →
        audit journal.
      </p>

      <section className="panel">
        <div className="panel-head">
          <h2>All Requests</h2>
          <div className="actions">
            <NoInvoiceModal />
            <NewRequestModal />
          </div>
        </div>
        {requests.length === 0 ? (
          <div className="empty-state">No requests yet — upload your first invoice.</div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Vendor</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Requester</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <RequestRow key={r.id} request={r} />
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

function RequestRow({
  request,
}: {
  request: Awaited<ReturnType<typeof prisma.paymentRequest.findMany>>[number];
}) {
  return (
    <tr>
      <td className="mono">
        <Link href={`/requests/${request.id}`}>#{request.number}</Link>
      </td>
      <td>
        {request.vendorName ?? <span className="muted">—</span>}
        {request.noInvoice && <span className="hint ml-sm">no invoice</span>}
      </td>
      <td className="mono">{formatMoney(request.amount?.toString(), request.currency)}</td>
      <td>
        <span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>
      </td>
      <td>{request.requesterName}</td>
      <td className="muted">{formatDateTime(request.updatedAt)}</td>
    </tr>
  );
}
