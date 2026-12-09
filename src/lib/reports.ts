// Standing reports (§10 of the design doc) — this demo builds three of them,
// straight from data the portal already keeps:
//
//  - Approval performance: how long requests spend at each stage, worked
//    out from the append-only journal (request_events): a stage starts at
//    the event that moved a request into it and ends at the one that moved
//    it out. Calendar time, not business hours (a simplification).
//  - Vendor register: every new vendor, bank-details change and
//    verification in the period, with who, when and on what evidence (the
//    request that brought the details in) — from the beneficiary registry.
//  - Cost centre spend: requests submitted in the period by cost centre —
//    amounts approved, paid, in progress, rejected — and who raised and
//    approved each one.
//
// Periods are whole days in UTC. Downloads (Excel / CSV) are in
// reportExport.ts; the full design's scheduled publication isn't built.

import type { RequestStatus } from '@prisma/client';
import { prisma } from './db';
import { ownerOf, PAYMENT_STATUS_LABELS, STATUS_LABELS } from './labels';
import { applyFilters, chipsFor, headerOf, type Column, type FilterParams } from './columnFilters';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Period {
  from: string; // YYYY-MM-DD, inclusive
  to: string; // YYYY-MM-DD, inclusive
}

// The period from ?from=&to=, defaulting to the last 90 days.
export function reportPeriod(params: { from?: string; to?: string }, now = new Date()): Period {
  const valid = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  const to = valid(params.to) ?? now.toISOString().slice(0, 10);
  const from = valid(params.from) ?? new Date(Date.parse(to) - 89 * DAY_MS).toISOString().slice(0, 10);
  return from <= to ? { from, to } : { from: to, to: from };
}

const periodBounds = (p: Period) => ({ gte: new Date(`${p.from}T00:00:00Z`), lt: new Date(Date.parse(p.to) + DAY_MS) });

export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60000);
  if (minutes < 1) return '< 1 min';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h${minutes % 60 ? ` ${minutes % 60} min` : ''}`;
  const days = Math.floor(hours / 24);
  return `${days} d${hours % 24 ? ` ${hours % 24} h` : ''}`;
}

// ---------------------------------------------------------------- approval performance

type StageKey = 'CONFIRM' | 'OWNER' | 'FC' | 'CFO' | 'PAYMENT';

export const STAGES: { key: StageKey; label: string; who: string }[] = [
  { key: 'CONFIRM', label: 'Requester confirmation', who: 'Requester' },
  { key: 'OWNER', label: 'Owner Approval', who: 'Budget owner' },
  { key: 'FC', label: 'FC Review', who: 'Financial Controller' },
  { key: 'CFO', label: 'CFO Decision', who: 'CFO' },
  { key: 'PAYMENT', label: 'Payment (approved → paid)', who: 'Payment Officer' },
];

const STAGE_OF: Partial<Record<RequestStatus, StageKey>> = {
  AWAITING_CONFIRMATION: 'CONFIRM',
  OWNER_APPROVAL: 'OWNER',
  FC_REVIEW: 'FC',
  CFO_DECISION: 'CFO',
};

type Outcome = 'forward' | 'returned' | 'rejected';
const outcomeOf = (to: RequestStatus | null): Outcome =>
  to === 'REJECTED' ? 'rejected' : to === 'AWAITING_CONFIRMATION' ? 'returned' : 'forward';

interface Stint {
  stage: StageKey;
  ms: number;
  actor: string;
  outcome: Outcome;
}

export interface StageRow {
  key: StageKey;
  label: string;
  who: string;
  completed: number;
  forward: number;
  returned: number;
  rejected: number;
  averageMs: number | null;
  medianMs: number | null;
  longestMs: number | null;
  waitingNow: number;
  oldestWaitingMs: number | null;
}

export interface PersonRow {
  actor: string;
  stage: string;
  decisions: number;
  averageMs: number;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const toHours = (ms: number | null) => (ms === null ? null : Math.round((ms / 3_600_000) * 10) / 10);

// Durations filter in hours; the page shows them as "1 d 4 h".
export const STAGE_COLUMNS: Column<StageRow>[] = [
  { key: 'stage', label: 'Stage', kind: 'select', value: (r) => r.label },
  { key: 'decided', label: 'Decided', kind: 'number', value: (r) => r.completed },
  { key: 'movedOn', label: 'Moved on', kind: 'number', value: (r) => r.forward },
  { key: 'returned', label: 'Returned', kind: 'number', value: (r) => r.returned },
  { key: 'rejected', label: 'Rejected', kind: 'number', value: (r) => r.rejected },
  { key: 'average', label: 'Average', kind: 'number', unit: 'hours', value: (r) => toHours(r.averageMs) },
  { key: 'median', label: 'Median', kind: 'number', unit: 'hours', value: (r) => toHours(r.medianMs) },
  { key: 'longest', label: 'Longest', kind: 'number', unit: 'hours', value: (r) => toHours(r.longestMs) },
  { key: 'waitingNow', label: 'Waiting now', kind: 'number', value: (r) => r.waitingNow },
  { key: 'oldestWaiting', label: 'Oldest waiting', kind: 'number', unit: 'hours', value: (r) => toHours(r.oldestWaitingMs) },
];

export const PERSON_COLUMNS: Column<PersonRow>[] = [
  { key: 'person', label: 'Person', kind: 'select', value: (r) => r.actor },
  { key: 'stage', label: 'Stage', kind: 'select', value: (r) => r.stage },
  { key: 'decisions', label: 'Decisions', kind: 'number', value: (r) => r.decisions },
  { key: 'decideTime', label: 'Average time to decide', kind: 'number', unit: 'hours', value: (r) => toHours(r.averageMs) },
];

export async function approvalPerformance(period: Period, p: FilterParams, now = new Date()) {
  const bounds = periodBounds(period);
  const events = await prisma.requestEvent.findMany({
    where: { OR: [{ toStatus: { not: null } }, { eventType: 'paid' }] },
    select: { requestId: true, seq: true, eventType: true, fromStatus: true, toStatus: true, actor: true, occurredAt: true },
    orderBy: [{ requestId: 'asc' }, { seq: 'asc' }],
  });

  // Walk each request's journal: open a stint on entering a stage, close
  // it on leaving. The payment stint opens at approval, closes when paid.
  const stints: Stint[] = [];
  const open = new Map<string, { stage: StageKey; since: Date }>(); // requestId → open stint
  for (const e of events) {
    const current = open.get(e.requestId);
    const closes = e.eventType === 'paid' ? current?.stage === 'PAYMENT' : !!e.fromStatus && !!current;
    if (current && closes) {
      if (e.occurredAt >= bounds.gte && e.occurredAt < bounds.lt) {
        stints.push({
          stage: current.stage,
          ms: e.occurredAt.getTime() - current.since.getTime(),
          actor: e.actor,
          outcome: e.eventType === 'paid' ? 'forward' : outcomeOf(e.toStatus),
        });
      }
      open.delete(e.requestId);
    }
    const next = e.toStatus === 'APPROVED' ? 'PAYMENT' : e.toStatus ? STAGE_OF[e.toStatus] : undefined;
    if (next) open.set(e.requestId, { stage: next, since: e.occurredAt });
  }
  // Payment stints only stay open while the request is still to be paid
  // (requests approved before the payment step existed may never close).
  const toBePaid = new Set(
    (await prisma.paymentRequest.findMany({ where: { paymentStatus: 'TO_BE_PAID' }, select: { id: true } })).map((r) => r.id)
  );

  const stages: StageRow[] = STAGES.map(({ key, label, who }) => {
    const done = stints.filter((s) => s.stage === key);
    const ms = done.map((s) => s.ms);
    const waiting = [...open.entries()]
      .filter(([id, o]) => o.stage === key && (key !== 'PAYMENT' || toBePaid.has(id)))
      .map(([, o]) => now.getTime() - o.since.getTime());
    return {
      key,
      label,
      who,
      completed: done.length,
      forward: done.filter((s) => s.outcome === 'forward').length,
      returned: done.filter((s) => s.outcome === 'returned').length,
      rejected: done.filter((s) => s.outcome === 'rejected').length,
      averageMs: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null,
      medianMs: ms.length ? median(ms) : null,
      longestMs: ms.length ? Math.max(...ms) : null,
      waitingNow: waiting.length,
      oldestWaitingMs: waiting.length ? Math.max(...waiting) : null,
    };
  });

  // Who decided, and how fast — the approval and payment stages only.
  const byPerson = new Map<string, { stage: string; ms: number[] }>();
  for (const s of stints) {
    if (s.stage === 'CONFIRM') continue;
    const stage = STAGES.find((x) => x.key === s.stage)!.label;
    const k = `${s.actor}\u0000${stage}`;
    const row = byPerson.get(k) ?? { stage, ms: [] };
    row.ms.push(s.ms);
    byPerson.set(k, row);
  }
  const people: PersonRow[] = [...byPerson.entries()]
    .map(([k, v]) => ({
      actor: k.split('\u0000')[0],
      stage: v.stage,
      decisions: v.ms.length,
      averageMs: v.ms.reduce((a, b) => a + b, 0) / v.ms.length,
    }))
    .sort((a, b) => a.stage.localeCompare(b.stage) || b.decisions - a.decisions);

  // Column filters (the stage one applies to both tables).
  return {
    stages: applyFilters(stages, STAGE_COLUMNS, p),
    people: applyFilters(people, PERSON_COLUMNS, p),
    stageHeaders: STAGE_COLUMNS.map((c) => headerOf(c, stages)),
    peopleHeaders: PERSON_COLUMNS.map((c) => headerOf(c, people)),
    chips: chipsFor([...STAGE_COLUMNS, ...PERSON_COLUMNS] as Column<never>[], p),
  };
}

// ---------------------------------------------------------------- vendor register

export interface VendorRegisterRow {
  at: Date;
  vendor: string;
  change: 'New vendor' | 'Bank details changed' | 'Verified' | 'Second verification';
  details: string; // the bank details concerned
  previous: string | null; // the details they replaced (bank details changed)
  by: string;
  evidence: { requestId: string; number: number; fileName: string | null } | null;
}

const bankDetails = (b: { iban: string | null; accountNumber: string | null; swift: string | null; bankCode: string | null }) =>
  [b.iban && `IBAN ${b.iban}`, b.accountNumber && `Acct ${b.accountNumber}`, b.swift, b.bankCode].filter(Boolean).join(' · ') || '—';

export const VENDOR_COLUMNS: Column<VendorRegisterRow>[] = [
  { key: 'when', label: 'When', kind: 'date', value: (r) => r.at.toISOString().slice(0, 10) },
  { key: 'vendor', label: 'Vendor', kind: 'text', value: (r) => r.vendor },
  { key: 'change', label: 'Change', kind: 'select', value: (r) => r.change },
  { key: 'bank', label: 'Bank details', kind: 'text', value: (r) => [r.details, r.previous].filter(Boolean).join(' ') },
  { key: 'by', label: 'By', kind: 'select', value: (r) => r.by },
  {
    key: 'evidence',
    label: 'Evidence',
    kind: 'text',
    value: (r) => (r.evidence ? `Request #${r.evidence.number} ${r.evidence.fileName ?? ''}` : ''),
  },
];

export async function vendorRegister(period: Period, p: FilterParams) {
  const bounds = periodBounds(period);
  const records = await prisma.beneficiary.findMany({
    where: {
      OR: [{ createdAt: bounds }, { verifiedAt: bounds }, { secondVerifiedAt: bounds }],
    },
    include: {
      supersedes: true,
      // The request whose confirmation brought these details in.
      requests: { orderBy: { number: 'asc' }, take: 1, select: { id: true, number: true, fileName: true, requesterName: true } },
    },
  });

  const rows: VendorRegisterRow[] = [];
  for (const b of records) {
    const first = b.requests[0];
    const evidence = first ? { requestId: first.id, number: first.number, fileName: first.fileName } : null;
    const inPeriod = (d: Date | null): d is Date => !!d && d >= bounds.gte && d < bounds.lt;
    if (inPeriod(b.createdAt)) {
      rows.push({
        at: b.createdAt,
        vendor: b.vendorName,
        change: b.supersedes ? 'Bank details changed' : 'New vendor',
        details: bankDetails(b),
        previous: b.supersedes ? bankDetails(b.supersedes) : null,
        by: first?.requesterName ?? '—',
        evidence,
      });
    }
    if (inPeriod(b.verifiedAt)) {
      rows.push({ at: b.verifiedAt, vendor: b.vendorName, change: 'Verified', details: bankDetails(b), previous: null, by: b.verifiedBy ?? '—', evidence });
    }
    if (inPeriod(b.secondVerifiedAt)) {
      rows.push({
        at: b.secondVerifiedAt,
        vendor: b.vendorName,
        change: 'Second verification',
        details: bankDetails(b),
        previous: null,
        by: b.secondVerifiedBy ?? '—',
        evidence,
      });
    }
  }
  rows.sort((a, b) => b.at.getTime() - a.at.getTime());
  const shown = applyFilters(rows, VENDOR_COLUMNS, p);

  const unverifiedNow = await prisma.beneficiary.count({
    where: {
      active: true,
      verified: false,
      ...(p.vendor && { vendorName: { contains: p.vendor, mode: 'insensitive' as const } }),
    },
  });
  return {
    rows: shown,
    summary: {
      newVendors: shown.filter((r) => r.change === 'New vendor').length,
      changes: shown.filter((r) => r.change === 'Bank details changed').length,
      verifications: shown.filter((r) => r.change === 'Verified' || r.change === 'Second verification').length,
      unverifiedNow,
    },
    headers: VENDOR_COLUMNS.map((c) => headerOf(c, rows)),
    chips: chipsFor(VENDOR_COLUMNS as Column<never>[], p),
  };
}

// ---------------------------------------------------------------- cost centre spend

// Requests submitted (uploaded) in the period, by cost centre: what was
// asked for, approved, paid, still in progress or rejected — and, per
// request, who raised it and who approved it. Amounts are never added
// across currencies (this demo has no FX rates), so every total is per
// currency. The request table's filters narrow the requests the summary is
// built from; the summary's own number filters then narrow its rows.

export interface SpendRow {
  costCentre: string; // "No cost centre yet" for requests not yet coded
  owner: string;
  currency: string;
  requests: number;
  approved: number;
  approvedAmount: number;
  paidAmount: number;
  inProgress: number;
  inProgressAmount: number;
  rejected: number;
}

export interface SpendRequest {
  id: string;
  number: number;
  submittedAt: Date;
  costCentre: string;
  owner: string;
  requester: string;
  vendor: string;
  amount: string | null;
  currency: string | null;
  status: RequestStatus;
  paymentStatus: 'TO_BE_PAID' | 'PAID' | null;
  ownerApproval: string; // who approved as budget owner, or why that step didn't happen
  finalApproval: string; // who gave the final approval (FC or CFO), or '—'
  approvedOn: Date | null;
  payerEntity: string | null;
}

const NO_COST_CENTRE = 'No cost centre yet';
const cents = (amount: unknown) => (amount === null || amount === undefined ? 0 : Math.round(Number(amount) * 100));
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const spendStatus = (r: Pick<SpendRequest, 'status' | 'paymentStatus'>) =>
  STATUS_LABELS[r.status] + (r.paymentStatus ? ` · ${PAYMENT_STATUS_LABELS[r.paymentStatus]}` : '');

export const SPEND_SUMMARY_COLUMNS: Column<SpendRow>[] = [
  { key: 'costCentre', label: 'Cost centre', kind: 'select', value: (r) => r.costCentre },
  { key: 'requests', label: 'Requests', kind: 'number', value: (r) => r.requests },
  { key: 'approved', label: 'Approved', kind: 'number', value: (r) => r.approved },
  { key: 'inApproval', label: 'In approval', kind: 'number', value: (r) => r.inProgress },
  { key: 'rejected', label: 'Rejected', kind: 'number', value: (r) => r.rejected },
  { key: 'approvedAmount', label: 'Approved amount', kind: 'number', value: (r) => r.approvedAmount },
  { key: 'paidAmount', label: 'Of which paid', kind: 'number', value: (r) => r.paidAmount },
  { key: 'inApprovalAmount', label: 'In approval amount', kind: 'number', value: (r) => r.inProgressAmount },
  { key: 'currency', label: 'Currency', kind: 'select', value: (r) => r.currency },
];

export const SPEND_REQUEST_COLUMNS: Column<SpendRequest>[] = [
  { key: 'number', label: '#', kind: 'text', value: (r) => `#${r.number}` },
  { key: 'submitted', label: 'Submitted', kind: 'date', value: (r) => isoDay(r.submittedAt) },
  { key: 'costCentre', label: 'Cost centre', kind: 'select', value: (r) => r.costCentre },
  { key: 'requester', label: 'Requester', kind: 'select', value: (r) => r.requester },
  { key: 'vendor', label: 'Vendor', kind: 'text', value: (r) => r.vendor },
  { key: 'amount', label: 'Amount', kind: 'number', value: (r) => (r.amount === null ? null : Number(r.amount)) },
  { key: 'currency', label: 'Currency', kind: 'select', value: (r) => r.currency ?? '—' },
  { key: 'status', label: 'Status', kind: 'select', value: spendStatus },
  { key: 'ownerApproval', label: 'Budget owner approval', kind: 'select', value: (r) => r.ownerApproval },
  { key: 'finalApproval', label: 'Final approval', kind: 'select', value: (r) => r.finalApproval },
  { key: 'payerEntity', label: 'Payer entity', kind: 'select', value: (r) => r.payerEntity ?? 'Not set' },
];

// One row per cost centre × currency, added up in cents.
function summarise(list: SpendRequest[]): SpendRow[] {
  const rows = new Map<string, SpendRow & { c: Record<'approved' | 'paid' | 'progress', number> }>();
  for (const r of list) {
    const currency = r.currency ?? '—';
    const key = `${r.costCentre}\u0000${currency}`;
    const row = rows.get(key) ?? {
      costCentre: r.costCentre, owner: r.owner, currency, requests: 0, approved: 0, approvedAmount: 0, paidAmount: 0,
      inProgress: 0, inProgressAmount: 0, rejected: 0, c: { approved: 0, paid: 0, progress: 0 },
    };
    row.requests++;
    if (r.status === 'APPROVED') {
      row.approved++;
      row.c.approved += cents(r.amount);
      if (r.paymentStatus === 'PAID') row.c.paid += cents(r.amount);
    } else if (r.status === 'REJECTED') {
      row.rejected++;
    } else {
      row.inProgress++;
      row.c.progress += cents(r.amount);
    }
    rows.set(key, row);
  }
  return [...rows.values()]
    .map(({ c, ...rest }) => ({ ...rest, approvedAmount: c.approved / 100, paidAmount: c.paid / 100, inProgressAmount: c.progress / 100 }))
    .sort((a, b) =>
      a.costCentre === NO_COST_CENTRE ? 1 : b.costCentre === NO_COST_CENTRE ? -1 : a.costCentre.localeCompare(b.costCentre) || a.currency.localeCompare(b.currency)
    );
}

// Totals per currency over the summary rows shown.
function totalsOf(rows: SpendRow[]): SpendRow[] {
  const totals = new Map<string, SpendRow>();
  const add = (a: number, b: number) => Math.round((a + b) * 100) / 100;
  for (const row of rows) {
    const t = totals.get(row.currency) ?? { ...row, costCentre: 'Total', owner: '', requests: 0, approved: 0, approvedAmount: 0, paidAmount: 0, inProgress: 0, inProgressAmount: 0, rejected: 0 };
    t.requests += row.requests;
    t.approved += row.approved;
    t.approvedAmount = add(t.approvedAmount, row.approvedAmount);
    t.paidAmount = add(t.paidAmount, row.paidAmount);
    t.inProgress += row.inProgress;
    t.inProgressAmount = add(t.inProgressAmount, row.inProgressAmount);
    t.rejected += row.rejected;
    totals.set(row.currency, t);
  }
  return [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency));
}

export async function costCentreSpend(period: Period, p: FilterParams) {
  const requests = await prisma.paymentRequest.findMany({
    where: { createdAt: periodBounds(period) },
    include: {
      costCentre: true,
      payerEntity: true,
      events: {
        where: { OR: [{ fromStatus: 'OWNER_APPROVAL', toStatus: 'FC_REVIEW' }, { toStatus: 'APPROVED' }] },
        orderBy: { seq: 'asc' },
      },
    },
    orderBy: { number: 'asc' },
  });

  const list: SpendRequest[] = requests.map((r) => {
    const ownerEvent = [...r.events].reverse().find((e) => e.fromStatus === 'OWNER_APPROVAL');
    const approvedEvent = [...r.events].reverse().find((e) => e.toStatus === 'APPROVED');
    const ownerApproval = ownerEvent
      ? `${ownerEvent.actor}${ownerEvent.comment?.includes('acting as delegate') ? ' (delegate)' : ''}`
      : r.status === 'OWNER_APPROVAL'
        ? 'Waiting'
        : r.mandateState === 'MATCHED'
          ? 'Skipped — mandate'
          : r.ownerUnmapped
            ? 'Skipped — no budget owner'
            : '—';
    return {
      id: r.id,
      number: r.number,
      submittedAt: r.createdAt,
      costCentre: r.costCentre?.name ?? NO_COST_CENTRE,
      owner: r.costCentre ? ownerOf(r.costCentre) : '—',
      requester: r.requesterName,
      vendor: r.vendorName ?? '—',
      amount: r.amount?.toString() ?? null,
      currency: r.currency,
      status: r.status,
      paymentStatus: r.paymentStatus,
      ownerApproval,
      finalApproval: approvedEvent?.actor ?? '—',
      approvedOn: approvedEvent?.occurredAt ?? null,
      payerEntity: r.payerEntity?.name ?? null,
    };
  });

  const shownRequests = applyFilters(list, SPEND_REQUEST_COLUMNS, p);
  const byCostCentre = applyFilters(summarise(shownRequests), SPEND_SUMMARY_COLUMNS, p);
  const allSummary = summarise(list);
  return {
    byCostCentre,
    totals: totalsOf(byCostCentre),
    requests: shownRequests,
    summaryHeaders: SPEND_SUMMARY_COLUMNS.map((c) => headerOf(c, allSummary)),
    requestHeaders: SPEND_REQUEST_COLUMNS.map((c) => headerOf(c, list)),
    chips: chipsFor([...SPEND_SUMMARY_COLUMNS, ...SPEND_REQUEST_COLUMNS] as Column<never>[], p),
  };
}
