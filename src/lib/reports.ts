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

import type { Prisma, RequestStatus } from '@prisma/client';
import { prisma } from './db';
import { ownerOf } from './labels';
import { requestFilterWhere, type RequestFilterInput } from './requestFilters';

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

// The filters a report can take besides its period — the same ones, with
// the same meaning, as on the Requests list (src/lib/requestFilters.ts).
// The vendor register only uses `q` (vendor name).
export const REPORT_FILTER_KEYS = ['q', 'costCentre', 'requester', 'currency', 'amount', 'amountMin', 'amountMax'] as const;
export type ReportFilters = Record<(typeof REPORT_FILTER_KEYS)[number], string>;

export function reportFilters(params: Partial<Record<string, string | string[]>>): ReportFilters {
  const one = (v: string | string[] | undefined) => (typeof v === 'string' ? v.trim() : '');
  return Object.fromEntries(REPORT_FILTER_KEYS.map((k) => [k, one(params[k])])) as ReportFilters;
}

const requestsWhere = (f: ReportFilters): Prisma.PaymentRequestWhereInput => requestFilterWhere(f as RequestFilterInput);

// What the filter dropdowns offer.
export async function reportFilterOptions() {
  const [costCentres, requesters, currencies] = await Promise.all([
    prisma.costCentre.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.paymentRequest.findMany({ distinct: ['requesterName'], select: { requesterName: true }, orderBy: { requesterName: 'asc' } }),
    prisma.paymentRequest.findMany({ distinct: ['currency'], where: { currency: { not: null } }, select: { currency: true }, orderBy: { currency: 'asc' } }),
  ]);
  return {
    costCentres,
    requesters: requesters.map((r) => r.requesterName),
    currencies: currencies.map((c) => c.currency!).filter(Boolean),
  };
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

export async function approvalPerformance(period: Period, filters: ReportFilters, now = new Date()) {
  const bounds = periodBounds(period);
  const events = await prisma.requestEvent.findMany({
    where: { OR: [{ toStatus: { not: null } }, { eventType: 'paid' }], request: requestsWhere(filters) },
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

  return { stages, people };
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

export async function vendorRegister(period: Period, filters: ReportFilters) {
  const bounds = periodBounds(period);
  const records = await prisma.beneficiary.findMany({
    where: {
      OR: [{ createdAt: bounds }, { verifiedAt: bounds }, { secondVerifiedAt: bounds }],
      ...(filters.q && { vendorName: { contains: filters.q, mode: 'insensitive' as const } }),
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

  const unverifiedNow = await prisma.beneficiary.count({
    where: {
      active: true,
      verified: false,
      ...(filters.q && { vendorName: { contains: filters.q, mode: 'insensitive' as const } }),
    },
  });
  return {
    rows,
    summary: {
      newVendors: rows.filter((r) => r.change === 'New vendor').length,
      changes: rows.filter((r) => r.change === 'Bank details changed').length,
      verifications: rows.filter((r) => r.change === 'Verified' || r.change === 'Second verification').length,
      unverifiedNow,
    },
  };
}

// ---------------------------------------------------------------- cost centre spend

// Requests submitted (uploaded) in the period, by cost centre: what was
// asked for, approved, paid, still in progress or rejected — and, per
// request, who raised it and who approved it. Amounts are never added
// across currencies (this demo has no FX rates), so every total is per
// currency.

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

export async function costCentreSpend(period: Period, filters: ReportFilters) {
  const requests = await prisma.paymentRequest.findMany({
    where: { AND: [{ createdAt: periodBounds(period) }, requestsWhere(filters)] },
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

  // One row per cost centre × currency, in cents while adding up.
  const rows = new Map<string, SpendRow & { c: Record<'approved' | 'paid' | 'progress', number> }>();
  const add = (costCentre: string, owner: string, r: (typeof requests)[number]) => {
    const currency = r.currency ?? '—';
    const key = `${costCentre}\u0000${currency}`;
    const row = rows.get(key) ?? {
      costCentre, owner, currency, requests: 0, approved: 0, approvedAmount: 0, paidAmount: 0,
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
  };
  for (const r of requests) {
    add(r.costCentre?.name ?? NO_COST_CENTRE, r.costCentre ? ownerOf(r.costCentre) : '—', r);
  }
  const finish = (row: SpendRow & { c: Record<'approved' | 'paid' | 'progress', number> }): SpendRow => {
    const { c, ...rest } = row;
    return { ...rest, approvedAmount: c.approved / 100, paidAmount: c.paid / 100, inProgressAmount: c.progress / 100 };
  };
  const byCostCentre = [...rows.values()]
    .map(finish)
    .sort((a, b) =>
      a.costCentre === NO_COST_CENTRE ? 1 : b.costCentre === NO_COST_CENTRE ? -1 : a.costCentre.localeCompare(b.costCentre) || a.currency.localeCompare(b.currency)
    );

  // Totals per currency across every cost centre.
  const totals = new Map<string, SpendRow>();
  for (const row of byCostCentre) {
    const t = totals.get(row.currency) ?? { ...row, costCentre: 'All cost centres', owner: '', requests: 0, approved: 0, approvedAmount: 0, paidAmount: 0, inProgress: 0, inProgressAmount: 0, rejected: 0 };
    t.requests += row.requests;
    t.approved += row.approved;
    t.approvedAmount = Math.round((t.approvedAmount + row.approvedAmount) * 100) / 100;
    t.paidAmount = Math.round((t.paidAmount + row.paidAmount) * 100) / 100;
    t.inProgress += row.inProgress;
    t.inProgressAmount = Math.round((t.inProgressAmount + row.inProgressAmount) * 100) / 100;
    t.rejected += row.rejected;
    totals.set(row.currency, t);
  }

  return { byCostCentre, totals: [...totals.values()].sort((a, b) => a.currency.localeCompare(b.currency)), requests: list };
}
