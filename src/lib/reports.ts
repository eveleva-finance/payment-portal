// Standing reports (§10 of the design doc) — this demo builds two of them,
// straight from data the portal already keeps:
//
//  - Approval performance: how long requests spend at each stage, worked
//    out from the append-only journal (request_events): a stage starts at
//    the event that moved a request into it and ends at the one that moved
//    it out. Calendar time, not business hours (a simplification).
//  - Vendor register: every new vendor, bank-details change and
//    verification in the period, with who, when and on what evidence (the
//    request that brought the details in) — from the beneficiary registry.
//
// Periods are whole days in UTC. Downloads (Excel / CSV) are in
// reportExport.ts; the full design's scheduled publication isn't built.

import type { RequestStatus } from '@prisma/client';
import { prisma } from './db';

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

export async function approvalPerformance(period: Period, now = new Date()) {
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

export async function vendorRegister(period: Period) {
  const bounds = periodBounds(period);
  const records = await prisma.beneficiary.findMany({
    where: { OR: [{ createdAt: bounds }, { verifiedAt: bounds }, { secondVerifiedAt: bounds }] },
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

  const unverifiedNow = await prisma.beneficiary.count({ where: { active: true, verified: false } });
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
