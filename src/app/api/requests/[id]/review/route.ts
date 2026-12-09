export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, TransitionError } from '@/lib/statemachine';
import { finalizeApprovedPayment } from '@/lib/paymentInstruction';
import { needsSecondVerifier } from '@/lib/roles';
import { getConfigValue } from '@/lib/routingConfig';
import { evaluateCfoTrigger } from '@/lib/cfoTrigger';
import { resolvePaymentMeans } from '@/lib/paymentMeans';
import { getCurrentUser } from '@/lib/auth';
import { isFinancialController, findCostCentreOwner } from '@/lib/permissions';
import { formatPayDay, payOnError } from '@/lib/paymentDays';
import type { RequestStatus } from '@prisma/client';
import { ownerOf } from '@/lib/labels';

type Action = 'approve' | 'reject' | 'return' | 'recode';

const SIMPLE_TARGET: Partial<Record<Action, RequestStatus>> = {
  reject: 'REJECTED',
  return: 'AWAITING_CONFIRMATION',
};

const EVENT_TYPE: Record<Action, string> = {
  approve: 'approved',
  reject: 'rejected',
  return: 'returned',
  recode: 'recoded',
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!isFinancialController(user)) {
    return NextResponse.json({ error: 'Only a Financial Controller may act at FC Review' }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const action = body?.action as Action | undefined;
  if (!action || !(action === 'approve' || action === 'recode' || SIMPLE_TARGET[action])) {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
  if ((action === 'reject' || action === 'return' || action === 'recode') && !comment) {
    return NextResponse.json({ error: 'A reason is required to reject, return or re-code the request' }, { status: 400 });
  }

  const current = await prisma.paymentRequest.findUnique({
    where: { id },
    include: { beneficiary: true, costCentre: true },
  });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (current.status !== 'FC_REVIEW') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — controller review is not available` },
      { status: 409 }
    );
  }

  // The FC confirms which Provectus entity pays (§3: "confirmed by the
  // FC") — detected from the invoice when it could be, chosen here if not.
  if (action === 'approve' && !current.payerEntityId) {
    return NextResponse.json({ error: 'Choose the payer entity before approving' }, { status: 409 });
  }

  // §3 payment means: a currency with no active row cannot reach Payment
  // Ready in the full design — simplified here to a hard block on approval,
  // since this demo has no separate payment-execution stage.
  const paymentMeans = resolvePaymentMeans(current.currency);
  if (action === 'approve' && !paymentMeans.active) {
    return NextResponse.json(
      {
        error: current.currency
          ? `No active payment means for currency "${current.currency}" — this payer entity isn't confirmed to pay in it yet`
          : 'No currency on this request — cannot resolve a payment means',
      },
      { status: 409 }
    );
  }

  // Phase 2: a first payment to a vendor, or one whose bank details just
  // changed, blocks approval until a Vendor Administrator verifies the
  // beneficiary record — mirroring §4's "a request with a new or
  // pending_verification beneficiary ... stops there until verification
  // completes", simplified from a payment-ready gate to an approval gate
  // since this demo has no separate payment-execution stage.
  if (action === 'approve' && (current.beneficiaryStatus === 'NEW' || current.beneficiaryStatus === 'MISMATCH')) {
    if (!current.beneficiary?.verified) {
      return NextResponse.json(
        { error: 'This vendor\'s beneficiary record must be verified before the request can be approved' },
        { status: 409 }
      );
    }
    const verifierThreshold = await getConfigValue<number>('vendor_two_verifier_threshold_usd');
    if (needsSecondVerifier(current.amount?.toString() ?? null, verifierThreshold) && !current.beneficiary.secondVerifiedBy) {
      return NextResponse.json(
        {
          error: `This request is at or above $${verifierThreshold.toLocaleString(
            'en-US'
          )} — a second Vendor Administrator must independently verify the beneficiary before approval`,
        },
        { status: 409 }
      );
    }
  }

  // §5: "an FC who re-codes sends it to the correct owner... with one
  // exception: a mandate draw's coding comes from the mandate, so
  // re-coding one is barred at the desk. If a draw is genuinely mis-coded,
  // the mandate is wrong and the fix is to supersede it."
  let newCostCentre: { id: string; name: string; ownerName: string | null } | null = null;
  if (action === 'recode') {
    if (current.mandateState === 'MATCHED') {
      return NextResponse.json(
        { error: "This request is a matched mandate draw — its coding comes from the mandate, not the FC. Supersede the mandate instead of re-coding this request." },
        { status: 409 }
      );
    }
    const nextCostCentreId = typeof body?.costCentreId === 'string' ? body.costCentreId.trim() : '';
    if (!nextCostCentreId) {
      return NextResponse.json({ error: 'Select the cost centre to re-code this request to' }, { status: 400 });
    }
    if (nextCostCentreId === current.costCentreId) {
      return NextResponse.json({ error: 'Select a different cost centre than the one already on this request' }, { status: 400 });
    }
    const found = await prisma.costCentre.findUnique({ where: { id: nextCostCentreId } });
    if (!found || !found.active) {
      return NextResponse.json({ error: 'Select a valid, active cost centre' }, { status: 400 });
    }
    // Re-coding sends the request to the new owner — refuse one nobody can act for.
    if (!(await findCostCentreOwner(found))) {
      return NextResponse.json(
        { error: `${found.name} has no active budget owner account — re-code to a cost centre with one` },
        { status: 409 }
      );
    }
    newCostCentre = found;
  }

  const actor = user.name;

  try {
    let target: RequestStatus;
    let eventType = EVENT_TYPE[action];
    let transitionComment: string | undefined = comment || undefined;
    let data: Record<string, unknown> | undefined = action === 'reject' ? { rejectReason: comment } : undefined;
    let changedFields: Record<string, { from: unknown; to: unknown }> | undefined;
    let cfoTrigger: Awaited<ReturnType<typeof evaluateCfoTrigger>> | null = null;

    if (action === 'approve') {
      // §5: "evaluate stage_triggers against the request's config snapshot"
      // — read at the end of FC Review, the moment the FC passes the
      // request on, so a request only reaches the CFO when a trigger
      // actually matches; otherwise it's done.
      cfoTrigger = await evaluateCfoTrigger({
        costCentreName: current.costCentre?.name ?? null,
        beneficiaryStatus: current.beneficiaryStatus,
        amount: current.amount?.toString() ?? null,
        mandateState: current.mandateState,
        mandateVariancePct: current.mandateVariancePct ? Number(current.mandateVariancePct) : null,
        noInvoice: current.noInvoice,
        ownerUnmapped: current.ownerUnmapped,
      });
      if (cfoTrigger.mode) {
        target = 'CFO_DECISION';
        eventType = 'passed_to_cfo';
        transitionComment = `Passed to the CFO (${cfoTrigger.mode === 'RELEASE' ? 'release' : 'approval'}): ${cfoTrigger.reasons.join('; ')}`;
        data = { cfoMode: cfoTrigger.mode, cfoTriggerReasons: cfoTrigger.reasons as unknown as object };
      } else {
        // The FC's approval is the last one: it schedules the payment (a
        // working day — default the next Tue/Thu payment run, chosen in
        // the browser). Only the CFO can mark one urgent.
        const payOn = typeof body?.payOn === 'string' ? body.payOn.trim() : '';
        const payError = payOnError(payOn);
        if (payError) return NextResponse.json({ error: payError }, { status: 400 });
        target = 'APPROVED';
        transitionComment = `${comment || 'Financial Controller approved the request'} — payment on ${formatPayDay(payOn)}`;
        data = { payOn: new Date(payOn), payUrgent: false, payScheduledBy: actor };
      }
    } else if (action === 'recode') {
      const label = (cc: { name: string; ownerName: string | null } | null) => (cc ? `${cc.name} (${ownerOf(cc)})` : null);
      target = 'OWNER_APPROVAL';
      data = { costCentreId: newCostCentre!.id, ownerUnmapped: false };
      changedFields = { costCentre: { from: label(current.costCentre), to: label(newCostCentre) } };
      transitionComment = `Re-coded to ${label(newCostCentre)} — ${comment}`;
    } else {
      target = SIMPLE_TARGET[action]!;
    }

    const updated = await transition({
      requestId: id,
      to: target,
      actor,
      eventType,
      comment: transitionComment,
      data,
      changedFields,
    });

    if (target === 'APPROVED') {
      await finalizeApprovedPayment(
        id,
        {
          amount: updated.amount!.toString(),
          currency: updated.currency!,
          vendorName: updated.vendorName,
          vendorIban: updated.vendorIban,
          vendorAccountNumber: updated.vendorAccountNumber,
          vendorSwift: updated.vendorSwift,
          vendorBankCode: updated.vendorBankCode,
          vendorBankName: updated.vendorBankName,
          vendorBankAddress: updated.vendorBankAddress,
          purposeCode: updated.purposeCode,
          mandateId: updated.mandateId,
          mandateState: updated.mandateState,
          mandateVariancePct: updated.mandateVariancePct ? Number(updated.mandateVariancePct) : null,
          invoiceDate: updated.invoiceDate,
        },
        { rail: paymentMeans.rail, label: paymentMeans.label }
      );
    }

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
