import Link from 'next/link';
import type { PaymentStatus, Prisma, RequestStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  STATUS_LABELS,
  PAYMENT_STATUS_LABELS,
  formatMoney,
  formatDate,
  formatDateTime,
  formatDay,
  formatWaiting,
  isLongWait,
} from '@/lib/labels';
import NewRequestModal from '@/components/NewRequestModal';
import NoInvoiceModal from '@/components/NoInvoiceModal';
import RequestFilters, { type RequestFilterValues } from '@/components/RequestFilters';
import { getConfigValue } from '@/lib/routingConfig';
import { isBeneficiaryVerified } from '@/lib/roles';
import { requireUser } from '@/lib/auth';
import { visibleRequestsWhere } from '@/lib/permissions';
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
// The payment tabs (To be paid / Paid) narrow Approved by the payment step.
const TABS: { key: string; label: string; statuses: RequestStatus[] | null; payment?: PaymentStatus }[] = [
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
  { key: 'to-be-paid', label: PAYMENT_STATUS_LABELS.TO_BE_PAID, statuses: ['APPROVED'], payment: 'TO_BE_PAID' },
  { key: 'paid', label: PAYMENT_STATUS_LABELS.PAID, statuses: ['APPROVED'], payment: 'PAID' },
  { key: 'rejected', label: STATUS_LABELS.REJECTED, statuses: ['REJECTED'] },
];

// "My queue": only what waits for the signed-in user (src/lib/myTasks.ts),
// longest-waiting first. Shown first — and opened by default — whenever
// there's anything in it.
const MY_QUEUE: (typeof TABS)[number] = { key: 'my-queue', label: 'My queue', statuses: null };

type SearchParams = Partial<Record<keyof RequestFilterValues | 'status' | 'page' | 'task', string>>;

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

  // Payment date, as in the list's column: the day it was paid, or — while
  // to be paid — the day it's scheduled for. Stored as @db.Date, so the
  // range is plain calendar days.
  const payFrom = dateParam(f.payFrom);
  const payTo = dateParam(f.payTo);
  if (payFrom || payTo) {
    const range = { ...(payFrom && { gte: payFrom }), ...(payTo && { lte: payTo }) };
    and.push({
      OR: [
        { paymentStatus: 'PAID', paidOn: range },
        { paymentStatus: 'TO_BE_PAID', payOn: range },
      ],
    });
  }

  return and.length ? { AND: and } : {};
}

export default async function HomePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const me = await requireUser();
  const tasks = await getMyTasks(me);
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
    payFrom: params.payFrom ?? '',
    payTo: params.payTo ?? '',
    noInvoice: params.noInvoice === '1' ? '1' : '',
  };
  const hasQueue = tasks.requestIds.length > 0;
  const defaultTab = hasQueue ? MY_QUEUE.key : 'all';
  const tabKey = params.status ?? defaultTab;
  const tab = hasQueue && tabKey === MY_QUEUE.key ? MY_QUEUE : (TABS.find((t) => t.key === tabKey) ?? TABS[0]);
  const inQueue = tab === MY_QUEUE;
  // A task card narrows the queue to one kind of task.
  const taskGroup = inQueue ? tasks.groups.find((g) => g.key === params.task) : undefined;
  // Requesters and budget owners only ever see their own (and their cost centres') requests.
  const visible = await visibleRequestsWhere(me);
  const filtered: Prisma.PaymentRequestWhereInput = visible ? { AND: [filterWhere(filters), visible] } : filterWhere(filters);
  const where: Prisma.PaymentRequestWhereInput = inQueue
    ? { AND: [filtered, { id: { in: taskGroup ? taskGroup.requestIds : tasks.requestIds } }] }
    : tab.statuses
      ? { AND: [filtered, { status: { in: tab.statuses } }, ...(tab.payment ? [{ paymentStatus: tab.payment }] : [])] }
      : filtered;

  const [total, queueCount, byStatus, byPayment, requesterRows, currencyRows, costCentres] = await Promise.all([
    prisma.paymentRequest.count({ where }),
    hasQueue ? prisma.paymentRequest.count({ where: { AND: [filtered, { id: { in: tasks.requestIds } }] } }) : 0,
    prisma.paymentRequest.groupBy({
      by: ['status'],
      where: filtered,
      _count: { _all: true },
    }),
    prisma.paymentRequest.groupBy({
      by: ['paymentStatus'],
      where: filtered,
      _count: { _all: true },
    }),
    prisma.paymentRequest.findMany({
      distinct: ['requesterName'],
      where: visible ?? undefined,
      select: { requesterName: true },
      orderBy: { requesterName: 'asc' },
    }),
    prisma.paymentRequest.findMany({
      distinct: ['currency'],
      where: { AND: [{ currency: { not: null } }, visible ?? {}] },
      select: { currency: true },
      orderBy: { currency: 'asc' },
    }),
    prisma.costCentre.findMany({
      orderBy: { name: 'asc' },
      select: { id: true, name: true },
    }),
  ]);
  const twoVerifierThresholdUsd = await getConfigValue<number>('vendor_two_verifier_threshold_usd');

  const countFor = (t: (typeof TABS)[number]) =>
    t.payment
      ? (byPayment.find((p) => p.paymentStatus === t.payment)?._count._all ?? 0)
      : byStatus.filter((s) => !t.statuses || t.statuses.includes(s.status)).reduce((sum, s) => sum + s._count._all, 0);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const requested = Number.parseInt(params.page ?? '1', 10);
  const page = Number.isNaN(requested) ? 1 : Math.min(Math.max(requested, 1), pageCount);
  const requests = await prisma.paymentRequest.findMany({
    where,
    include: ROW_INCLUDE,
    // My queue: urgent payments first, then by payment date, then longest waiting.
    orderBy: inQueue
      ? [{ payUrgent: 'desc' }, { payOn: { sort: 'asc', nulls: 'last' } }, { updatedAt: 'asc' }]
      : { number: 'desc' },
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE,
  });

  // Links keep the active filters; a new tab or filter starts again at page 1.
  const hrefFor = (overrides: { status?: string; page?: number }) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);
    const status = overrides.status ?? tab.key;
    if (status !== defaultTab) query.set('status', status);
    if (!overrides.status && taskGroup) query.set('task', taskGroup.key);
    if (overrides.page && overrides.page > 1) query.set('page', String(overrides.page));
    const qs = query.toString();
    return qs ? `/?${qs}` : '/';
  };
  const anyFilter = Object.values(filters).some(Boolean);
  const now = new Date();

  return (
    <>
      <h1>Payment Requests</h1>
      {/* The CFO and CEO approve requests but don't raise them, so the how-to line is left out for them. */}
      {me.role !== 'CFO' && me.role !== 'CEO' && (
        <p className="lead">
          Upload a PDF invoice → fields fill in automatically → review and confirm → it goes for approval.
        </p>
      )}

      <TaskCards tasks={tasks} selected={taskGroup?.key} now={now} />

      <section className="panel sticky-list">
        <div className="panel-head">
          <h2>All Requests</h2>
          <div className="actions">
            <NoInvoiceModal />
            <NewRequestModal />
          </div>
        </div>

        <nav className="status-tabs" aria-label="Filter by status">
          {hasQueue && (
            <Link
              href={hrefFor({ status: MY_QUEUE.key })}
              className={inQueue ? 'my-queue active' : 'my-queue'}
              aria-current={inQueue ? 'page' : undefined}
            >
              {MY_QUEUE.label} <span className="count">{queueCount}</span>
            </Link>
          )}
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={hrefFor({ status: t.key })}
              className={t.key === tab.key ? 'active' : ''}
              aria-current={t.key === tab.key ? 'page' : undefined}
            >
              {t.label} <span className="count">{countFor(t)}</span>
            </Link>
          ))}
        </nav>

        {inQueue && (
          <p className="queue-note">
            {taskGroup ? `Showing your ${taskGroup.label[1].toLowerCase()} only` : 'Showing only what waits for you'} —
            longest waiting first.{' '}
            {taskGroup ? (
              <Link href={hrefFor({ status: MY_QUEUE.key })}>Show all my tasks</Link>
            ) : (
              <>Use “All” for every request.</>
            )}
          </p>
        )}

        <RequestFilters
          key={JSON.stringify(filters)}
          initial={filters}
          status={tab.key === defaultTab ? '' : tab.key}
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
                <th>Payment</th>
                <th>Payment date</th>
                <th>Requester</th>
                <th>Cost centre</th>
                <th>Submitted</th>
                <th>{inQueue ? 'Waiting' : 'Updated'}</th>
              </tr>
            </thead>
            <tbody>
              {requests.map((r) => (
                <RequestRow
                  key={r.id}
                  request={r}
                  waitingAsOf={inQueue ? now : null}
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
function RequestRow({
  request,
  verified,
  waitingAsOf,
}: {
  request: RequestRowData;
  verified: boolean;
  waitingAsOf: Date | null; // set in "My queue": show how long it has waited instead of when it changed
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
      {cell(
        request.paymentStatus ? (
          <>
            <span className={`status-pill payment-${request.paymentStatus}`}>
              {PAYMENT_STATUS_LABELS[request.paymentStatus]}
            </span>
            {request.paymentStatus === 'TO_BE_PAID' && request.payUrgent && (
              <span className="status-pill payment-URGENT ml-sm">Urgent</span>
            )}
          </>
        ) : (
          <span className="muted">—</span>
        )
      )}
      {/* When it was paid (in a green pill, like Paid / Approved); until then,
          when it's scheduled to be (small grey text, like Submitted / Updated). */}
      {request.paymentStatus === 'PAID' && request.paidOn
        ? cell(<span className="status-pill payment-PAID">{formatDay(request.paidOn)}</span>, 'nowrap')
        : request.paymentStatus === 'TO_BE_PAID' && request.payOn
          ? cell(formatDay(request.payOn), 'nowrap pay-date muted')
          : cell('—', 'nowrap pay-date muted')}
      {cell(request.requesterName)}
      {cell(request.costCentre?.name ?? <span className="muted">—</span>)}
      {cell(formatDate(request.createdAt), 'muted')}
      {waitingAsOf
        ? cell(
            formatWaiting(request.updatedAt, waitingAsOf),
            isLongWait(request.updatedAt, waitingAsOf) ? 'waiting-long' : undefined
          )
        : cell(formatDateTime(request.updatedAt), 'muted')}
    </tr>
  );
}

// One card per kind of task waiting on the signed-in user (src/lib/myTasks.ts):
// how many, and how long the oldest has waited. A card opens "My queue"
// narrowed to that task (mandates: the Mandates page). Hidden when there's
// nothing to do.
function TaskCards({ tasks, selected, now }: { tasks: MyTasks; selected?: string; now: Date }) {
  const cards = tasks.groups.map((g) => ({
    key: g.key,
    href: `/?status=my-queue&task=${g.key}`,
    count: g.requestIds.length,
    label: g.requestIds.length === 1 ? g.label[0] : g.label[1],
    since: g.oldest,
    urgent: g.urgent,
  }));
  if (tasks.mandatesToSignOff && tasks.oldestMandate) {
    cards.push({
      key: 'mandates',
      href: '/mandates',
      count: tasks.mandatesToSignOff,
      label: tasks.mandatesToSignOff === 1 ? 'Mandate to sign off' : 'Mandates to sign off',
      since: tasks.oldestMandate,
      urgent: 0,
    });
  }
  if (!cards.length) return null;
  return (
    <nav className="task-cards" aria-label="Waiting for you">
      {cards.map((c) => (
        <Link key={c.key} href={c.href} className={c.key === selected ? 'task-card selected' : 'task-card'}>
          <span className="task-count">{c.count}</span>
          <span className="task-label">{c.label}</span>
          <span className="task-meta">
            {c.urgent > 0 ? (
              <span className="waiting-long">{c.urgent} urgent</span>
            ) : (
              <span className={isLongWait(c.since, now) ? 'waiting-long' : undefined}>
                {c.count === 1 ? 'waiting' : 'oldest'} {formatWaiting(c.since, now)}
              </span>
            )}
            <span className="task-arrow">→</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
