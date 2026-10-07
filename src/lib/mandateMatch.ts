// §5 "Mandate matching": run at confirmation in this demo (not at
// extraction — bank-detail matching already happens at confirm here too,
// see confirm/route.ts), in the two stages the design doc describes.
//
// Stage 1 finds a candidate: a mandate for this exact beneficiary + currency,
// ACTIVE or SUSPENDED, whose validity covers the reference date. (The full
// design keys on contractor_id; this demo has no separate contractor model,
// so beneficiaryId — which already stands in for vendor identity — is the
// match key instead, same simplification `src/lib/beneficiary.ts` already
// discloses.)
//
// Stage 2 tests the candidate: amount within tolerance, a draw still
// available for the period, and the mandate not suspended. Any failure
// gives DEVIATED rather than MATCHED — "a deviated draw takes the ordinary
// chain... the deviation trigger then forces CFO Decision in approval mode."
//
// Periods here are calendar-anchored (e.g. every January starts a new
// MONTHLY period), not anchored to the mandate's validFrom date the way the
// full design describes — simpler, and close enough for a demo where test
// mandates are created to start on a period boundary anyway.

import { prisma } from './db';
import type { Mandate, MandatePeriodicity, MandateState, CostCentre } from '@prisma/client';

export function periodKey(date: Date, periodicity: MandatePeriodicity): string {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth(); // 0-11
  switch (periodicity) {
    case 'MONTHLY':
      return `${y}-M${String(m + 1).padStart(2, '0')}`;
    case 'QUARTERLY':
      return `${y}-Q${Math.floor(m / 3) + 1}`;
    case 'SEMIANNUAL':
      return `${y}-H${Math.floor(m / 6) + 1}`;
    case 'ANNUAL':
      return `${y}`;
  }
}

export interface MandateMatchResult {
  mandateId: string | null;
  mandateName: string | null;
  mandateState: MandateState;
  variancePct: number | null;
  reasons: string[]; // populated only for DEVIATED — fed into the CFO trigger
  costCentre: CostCentre | null; // the mandate's coding, to copy onto the request when MATCHED
}

export async function matchMandate(input: {
  beneficiaryId: string;
  currency: string;
  amount: string;
  refDate: Date;
}): Promise<MandateMatchResult> {
  const candidate = await prisma.mandate.findFirst({
    where: {
      beneficiaryId: input.beneficiaryId,
      currency: input.currency.toUpperCase(),
      status: { in: ['ACTIVE', 'SUSPENDED'] },
      validFrom: { lte: input.refDate },
      validTo: { gte: input.refDate },
    },
    include: { costCentre: true },
  });
  if (!candidate) {
    return { mandateId: null, mandateName: null, mandateState: 'NONE', variancePct: null, reasons: [], costCentre: null };
  }

  const amountNum = Number.parseFloat(input.amount);
  const mandateAmount = Number(candidate.amount);
  const variancePct = ((amountNum - mandateAmount) / mandateAmount) * 100;
  const withinTolerance = Math.abs(variancePct) <= Number(candidate.tolerancePct);

  const key = periodKey(input.refDate, candidate.periodicity);
  const drawCount = await prisma.mandateDraw.count({ where: { mandateId: candidate.id, periodKey: key } });
  const drawAvailable = drawCount < candidate.maxDrawsPerPeriod;

  const reasons: string[] = [];
  if (!withinTolerance) {
    reasons.push(
      `Amount varies ${variancePct >= 0 ? '+' : ''}${variancePct.toFixed(1)}% from the mandate's approved $${mandateAmount.toLocaleString('en-US')} (tolerance ±${Number(candidate.tolerancePct)}%)`
    );
  }
  if (!drawAvailable) {
    reasons.push(`No draw available for period ${key} (already drawn ${drawCount}/${candidate.maxDrawsPerPeriod})`);
  }
  // §5: "Suspended mandates are candidates deliberately — that is how a
  // suspension reaches the CFO rather than quietly dropping its payments
  // into an ordinary owner approval."
  if (candidate.status === 'SUSPENDED') {
    reasons.push('This mandate is suspended — its draws require CFO review');
  }

  if (withinTolerance && drawAvailable && candidate.status === 'ACTIVE') {
    return {
      mandateId: candidate.id,
      mandateName: candidate.name,
      mandateState: 'MATCHED',
      variancePct,
      reasons: [],
      costCentre: candidate.costCentre,
    };
  }
  return {
    mandateId: candidate.id,
    mandateName: candidate.name,
    mandateState: 'DEVIATED',
    variancePct,
    reasons,
    costCentre: candidate.costCentre,
  };
}

// §5: "A draw is claimed on entry to Approved, not at extraction... the
// claim runs in the approving transaction." Called for both MATCHED and
// DEVIATED-but-approved requests — a deviated draw still consumes the
// period once approved (`outcome` just records that it deviated). The one
// case this refuses is a second draw this period, caught by the DB trigger
// (see migration.sql) rather than application code; that failure is
// expected and recoverable — the payment is still Approved, it simply
// isn't counted toward the mandate's period, same as the design doc's
// "released rows do not count against the period."
export async function claimMandateDraw(opts: {
  requestId: string;
  mandateId: string;
  amount: string;
  mandateState: Extract<MandateState, 'MATCHED' | 'DEVIATED'>;
  variancePct: number | null;
  refDate: Date;
}): Promise<void> {
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM mandates WHERE id = ${opts.mandateId} FOR UPDATE`;
      const mandate = await tx.mandate.findUniqueOrThrow({ where: { id: opts.mandateId } });
      const key = periodKey(opts.refDate, mandate.periodicity);
      const existing = await tx.mandateDraw.findMany({
        where: { mandateId: opts.mandateId, periodKey: key },
        select: { drawSeq: true },
      });
      const nextSeq = existing.length ? Math.max(...existing.map((d) => d.drawSeq)) + 1 : 1;
      await tx.mandateDraw.create({
        data: {
          mandateId: opts.mandateId,
          requestId: opts.requestId,
          periodKey: key,
          drawSeq: nextSeq,
          amount: opts.amount,
          variancePct: opts.variancePct ?? 0,
          outcome: opts.mandateState === 'MATCHED' ? 'WITHIN_TOLERANCE' : 'DEVIATED',
        },
      });
    });
  } catch (err) {
    console.error(`mandate draw not claimed for request ${opts.requestId} (mandate ${opts.mandateId}):`, err);
  }
}

export async function listMandates(): Promise<(Mandate & { beneficiary: { vendorName: string }; costCentre: CostCentre })[]> {
  return prisma.mandate.findMany({
    include: { beneficiary: { select: { vendorName: true } }, costCentre: true },
    orderBy: { createdAt: 'desc' },
  });
}
