import Link from 'next/link';
import { prisma } from '@/lib/db';
import { STATUS_LABELS, formatMoney, formatDateTime } from '@/lib/labels';
import NewRequestModal from '@/components/NewRequestModal';
import NoInvoiceModal from '@/components/NoInvoiceModal';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

export default async function HomePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const total = await prisma.paymentRequest.count();
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt((await searchParams).page ?? '1', 10);
  const page = Number.isNaN(requested) ? 1 : Math.min(Math.max(requested, 1), pageCount);
  const requests = await prisma.paymentRequest.findMany({
    orderBy: { number: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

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
        {total > PAGE_SIZE && (
          <div className="pager">
            <span className="muted">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            {page > 1 ? <Link href={`/?page=${page - 1}`}>← Previous</Link> : <span className="muted">← Previous</span>}
            <span>
              Page {page} of {pageCount}
            </span>
            {page < pageCount ? <Link href={`/?page=${page + 1}`}>Next →</Link> : <span className="muted">Next →</span>}
          </div>
        )}
      </section>
    </>
  );
}

// The whole row opens the request: every cell is the same link (only the
// first one is a tab stop, so keyboard users don't tab six times per row).
function RequestRow({
  request,
}: {
  request: Awaited<ReturnType<typeof prisma.paymentRequest.findMany>>[number];
}) {
  const href = `/requests/${request.id}`;
  const cell = (content: React.ReactNode, className?: string, first = false) => (
    <td className={`row-link ${className ?? ''}`}>
      <Link href={href} tabIndex={first ? undefined : -1}>
        {content}
      </Link>
    </td>
  );
  return (
    <tr className="clickable-row">
      {cell(`#${request.number}`, 'mono', true)}
      {cell(
        <>
          {request.vendorName ?? <span className="muted">—</span>}
          {request.noInvoice && <span className="hint ml-sm">no invoice</span>}
        </>
      )}
      {cell(formatMoney(request.amount?.toString(), request.currency), 'mono')}
      {cell(<span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>)}
      {cell(request.requesterName)}
      {cell(formatDateTime(request.updatedAt), 'muted')}
    </tr>
  );
}
