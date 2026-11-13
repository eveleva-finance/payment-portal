import Link from 'next/link';
import type { Prisma, RequestStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import { STATUS_LABELS, formatMoney, formatDate, formatDateTime } from '@/lib/labels';
import NewRequestModal from '@/components/NewRequestModal';
import NoInvoiceModal from '@/components/NoInvoiceModal';
import RequestFilters, { type RequestFilterValues } from '@/components/RequestFilters';
import { getConfigValue } from '@/lib/routingConfig';
import { isBeneficiaryVerified } from '@/lib/roles';
import { requireUser } from '@/lib/auth';
import { getMyTasks, type MyTasks } from '@/lib/myTasks';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

// What a list row shows besides the request itself.
const ROW_INCLUDE = {
  costCentre: { select: { name: true } },
  beneficiary: { select: { verified: true, secondVerifiedBy: true } },
} satisfies Prisma.PaymentRequestInclude;

// Status tabs. EXTRACTING lasts only a few seconds after upload, so it
// has no tab of its own (those requests show under All).
const TABS: { key: string; label: string; statuses: RequestStatus[] | null }[] = [
  { key: 'all', label: 'All', statuses: null },
  {
    key: 'awaiting-confirmation',
    label: STATUS_LABELS.AWAITING_CONFIRMATION,
    statuses: ['AWAITING_CONFIRMATION'],
  },
  {
    key: 'owner-approval',
    label: STATUS_LABELS.OWNER_APPROVAL,
    statuses: ['OWNER_APPROVAL'],
  },
  {
    key: 'fc-review',
    label: STATUS_LABELS.FC_REVIEW,
    statuses: ['FC_REVIEW'],
  },
  {
    key: 'cfo-decision',
    label: STATUS_LABELS.CFO_DECISION,
    statuses: ['CFO_DECISION'],
  },
  { key: 'approved', label: STATUS_LABELS.APPROVED, statuses: ['APPROVED'] },
  { key: 'rejected', label: STATUS_LABELS.REJECTED, statuses: ['REJECTED'] },
];

type SearchParams = Partial<Record<keyof RequestFilterValues | 'status' | 'page', string>>;

function amountParam(value: string | undefined): number | null {
  if (!value?.trim()) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function dateParam(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// Everything except the status tab. Dates are whole UTC days — a demo
// simplification; there's no per-user time zone.
function filterWhere(f: RequestFilterValues): Prisma.PaymentRequestWhereInput {
  const and: Prisma.PaymentRequestWhereInput[] = [];

  const q = f.q.trim().replace(/^#/, '');
  if (q) {
    const or: Prisma.PaymentRequestWhereInput[] = [
      { vendorName: { contains: q, mode: 'insensitive' } },
      { invoiceNumber: { contains: q, mode: 'insensitive' } },
    ];
    if (/^\d{1,9}$/.test(q)) or.push({ number: Number(q) });
    and.push({ OR: or });
  }
  if (f.requester) and.push({ requesterName: f.requester });
  if (f.costCentre) and.push({ costCentreId: f.costCentre });
  if (f.currency) and.push({ currency: f.currency });
  if (f.noInvoice === '1') and.push({ noInvoice: true });

  const exact = amountParam(f.amount);
  const min = amountParam(f.amountMin);
  const max = amountParam(f.amountMax);
  if (exact !== null) and.push({ amount: exact });
  else if (min !== null || max !== null) {
    and.push({
      amount: {
        ...(min !== null && { gte: min }),
        ...(max !== null && { lte: max }),
      },
    });
  }

  const from = dateParam(f.from);
  const to = dateParam(f.to);
  if (from || to) {
    const toExclusive = to && new Date(to.getTime() + 24 * 60 * 60 * 1000);
    and.push({
      createdAt: {
        ...(from && { gte: from }),
        ...(toExclusive && { lt: toExclusive }),
      },
    });
  }

  return and.length ? { AND: and } : {};
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const tasks = await getMyTasks(await requireUser());
  const filters: RequestFilterValues = {
    q: params.q ?? '',
    requester: params.requester ?? '',
    costCentre: params.costCentre ?? '',
    currency: params.currency ?? '',
    amount: params.amount ?? '',
    amountMin: params.amountMin ?? '',
    amountMax: params.amountMax ?? '',
    from: params.from ?? '',
    to: params.to ?? '',
    noInvoice: params.noInvoice === '1' ? '1' : '',
  };
  const tab = TABS.find((t) => t.key === params.status) ?? TABS[0];
  const filtered = filterWhere(filters);
  const where: Prisma.PaymentRequestWhereInput = tab.statuses
    ? { AND: [filtered, { status: { in: tab.statuses } }] }
    : filtered;

  const [total, byStatus, requesterRows, currencyRows, costCentres] = await Promise.all([
    prisma.paymentRequest.count({ where }),
    prisma.paymentRequest.groupBy({
      by: ['status'],
      where: filtered,
      _count: { _all: true },
    }),
    prisma.paymentRequest.findMany({
      distinct: ['requesterName'],
      select: { requesterName: true },
      orderBy: { requesterName: 'asc' },
    }),
    prisma.paymentRequest.findMany({
      distinct: ['currency'],
      where: { currency: { not: null } },
      select: { currency: true },
      orderBy: { currency: 'asc' },
    }),
    prisma.costCentre.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);
  const twoVerifierThresholdUsd = await getConfigValue<number>('vendor_two_verifier_threshold_usd');

  const countFor = (statuses: RequestStatus[] | null) =>
    byStatus.filter((s) => !statuses || statuses.includes(s.status)).reduce((sum, s) => sum + s._count._all, 0);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt(params.page ?? '1', 10);
  const page = Number.isNaN(requested) ? 1 : Math.min(Math.max(requested, 1), pageCount);
  const requests = await prisma.paymentRequest.findMany({
    where,
    include: ROW_INCLUDE,
    orderBy: { number: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  // Links keep the active filters; a new tab or filter starts again at page 1.
  const hrefFor = (overrides: { status?: string; page?: number }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    const status = overrides.status ?? tab.key;
    if (status !== 'all') query.set('status', status);
    if (overrides.page && overrides.page > 1) query.set('page', String(overrides.page));
    const qs = query.toString();
    return qs ? `/?${qs}` : '/';
  };
  const anyFilter = Object.values(filters).some(Boolean);

  return (
    <>
      <h1>Payment Requests</h1>
      <p className="lead">
        Upload a PDF invoice → fields fill in automatically → review and confirm → it goes for approval.
      </p>

      <NeedsYourAction tasks={tasks} />

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All Requests</h2>
          <div className="actions">
            <NoInvoiceModal />
            <NewRequestModal />
          </div>
        </div>

        <nav className="status-tabs" aria-label="Filter by status">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={hrefFor({ status: t.key })}
              className={t.key === tab.key ? 'active' : ''}
              aria-current={t.key === tab.key ? 'page' : undefined}
            >
              {t.label} <span className="count">{countFor(t.statuses)}</span>
            </Link>
          ))}
        </nav>

        <RequestFilters
          key={JSON.stringify(filters)}
          initial={filters}
          status={tab.key === 'all' ? '' : tab.key}
          requesters={requesterRows.map((r) => r.requesterName)}
          currencies={currencyRows.map((r) => r.currency).filter((c): c is string => !!c)}
          costCentres={costCentres}
        />

        {requests.length === 0 ? (
          <div className="empty-state">
            {total === 0 && !anyFilter && tab.key === 'all'
              ? 'No requests yet — upload your first invoice.'
              : 'No requests match these filters.'}
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Vendor</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Requester</th>
                <th>Cost centre</th>
                <th>Submitted</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <RequestRow
                  key={r.id}
                  request={r}
                  verified={isBeneficiaryVerified(
                    {
                      beneficiaryStatus: r.beneficiaryStatus,
                      amount: r.amount?.toString(),
                      beneficiary: r.beneficiary,
                    },
                    twoVerifierThresholdUsd
                  )}
                />
              ))}
            </tbody>
          </table>
        )}
        {total > PAGE_SIZE && (
          <div className="pager">
            <span className="muted">
              {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
            </span>
            {page > 1 ? (
              <Link href={hrefFor({ page: page - 1 })}>← Previous</Link>
            ) : (
              <span className="muted">← Previous</span>
            )}
            <span>
              Page {page} of {pageCount}
            </span>
            {page < pageCount ? (
              <Link href={hrefFor({ page: page + 1 })}>Next →</Link>
            ) : (
              <span className="muted">Next →</span>
            )}
          </div>
        )}
      </section>
    </>
  );
}

type RequestRowData = Prisma.PaymentRequestGetPayload<{ include: typeof ROW_INCLUDE }>;

// The whole row opens the request: every cell is the same link (only the
// first one is a tab stop, so keyboard users don't tab through every cell).
function RequestRow({ request, verified }: { request: RequestRowData; verified: boolean }) {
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
          {verified && (
            <span className="verified-badge ml-sm" title="Bank details verified by a Vendor Administrator">
              ✓ Verified
            </span>
          )}
          {request.noInvoice && <span className="hint ml-sm">no invoice</span>}
        </>
      )}
      {cell(formatMoney(request.amount?.toString(), request.currency), 'mono')}
      {cell(<span className={`status-pill status-${request.status}`}>{STATUS_LABELS[request.status]}</span>)}
      {cell(request.requesterName)}
      {cell(request.costCentre?.name ?? <span className="muted">—</span>)}
      {cell(formatDate(request.createdAt), 'muted')}
      {cell(formatDateTime(request.updatedAt), 'muted')}
    </tr>
  );
}

const SHOWN_PER_GROUP = 5;

// What's waiting on the signed-in user (src/lib/myTasks.ts). Every line is
// one big link — to the request itself when it's a single one, otherwise to
// the Requests list showing them — and with a single line the whole block
// is that link. Hidden when there's nothing to do.
function NeedsYourAction({ tasks }: { tasks: MyTasks }) {
  const lines = tasks.groups.map((g) => ({
    key: g.key,
    href: g.requests.length === 1 ? `/requests/${g.requests[0].id}` : g.listHref,
    content: (
      <>
        <strong>
          {g.requests.length} {g.requests.length === 1 ? 'request' : 'requests'}
        </strong>{' '}
        {g.label}:{' '}
        <span className="action-target">
          {g.requests
            .slice(0, SHOWN_PER_GROUP)
            .map((r) => `#${r.number}${r.vendorName ? ` ${r.vendorName}` : ''}`)
            .join(', ')}
          {g.requests.length > SHOWN_PER_GROUP && ` and ${g.requests.length - SHOWN_PER_GROUP} more`}
        </span>
      </>
    ),
  }));
  if (tasks.mandatesToSignOff > 0) {
    lines.push({
      key: 'mandates',
      href: '/mandates',
      content: (
        <>
          <strong>
            {tasks.mandatesToSignOff} {tasks.mandatesToSignOff === 1 ? 'mandate' : 'mandates'}
          </strong>{' '}
          waiting for your sign-off: <span className="action-target">Review mandates</span>
        </>
      ),
    });
  }
  if (!lines.length) return null;

  if (lines.length === 1) {
    return (
      <Link href={lines[0].href} className="action-panel action-panel-link">
        <h2>Needs your action</h2>
        <div className="action-line">
          {lines[0].content}
          <span className="action-arrow">→</span>
        </div>
      </Link>
    );
  }
  return (
    <section className="action-panel">
      <h2>Needs your action</h2>
      {lines.map((l) => (
        <Link key={l.key} href={l.href} className="action-line action-row">
          {l.content}
          <span className="action-arrow">→</span>
        </Link>
      ))}
    </section>
  );
}
