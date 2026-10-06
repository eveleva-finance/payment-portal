export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, appendEvent, TransitionError } from '@/lib/statemachine';
import { buildPaymentInstruction } from '@/lib/paymentInstruction';
import { needsSecondVerifier } from '@/lib/roles';
import { getConfigValue } from '@/lib/routingConfig';
import { resolvePaymentMeans } from '@/lib/paymentMeans';
import type { RequestStatus } from '@prisma/client';

type Action = 'approve' | 'reject' | 'return';

const TARGET: Record<Action, RequestStatus> = {
  approve: 'APPROVED',
  reject: 'REJECTED',
  return: 'AWAITING_CONFIRMATION',
};

const EVENT_TYPE: Record<Action, string> = {
  approve: 'approved',
  reject: 'rejected',
  return: 'returned',
};

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  const action = body?.action as Action | undefined;
  if (!action || !TARGET[action]) {
    return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
  }

  const comment = typeof body?.comment === 'string' ? body.comment.trim() : '';
  if ((action === 'reject' || action === 'return') && !comment) {
    return NextResponse.json({ error: 'A reason is required to reject or return the request' }, { status: 400 });
  }

  const current = await prisma.paymentRequest.findUnique({
    where: { id },
    include: { beneficiary: true },
  });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (current.status !== 'FC_REVIEW') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — controller review is not available` },
      { status: 409 }
    );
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

  const actor = typeof body?.actor === 'string' && body.actor.trim() ? body.actor.trim() : current.fcName;

  try {
    const updated = await transition({
      requestId: id,
      to: TARGET[action],
      actor,
      eventType: EVENT_TYPE[action],
      comment: comment || (action === 'approve' ? 'Financial Controller approved the request' : undefined),
      data: action === 'reject' ? { rejectReason: comment } : undefined,
    });

    if (action === 'approve') {
      const instruction = await buildPaymentInstruction(
        id,
        updated.amount!.toString(),
        updated.currency!,
        {
          vendorName: updated.vendorName!,
          iban: updated.vendorIban,
          accountNumber: updated.vendorAccountNumber,
          swift: updated.vendorSwift,
          bankCode: updated.vendorBankCode,
          bankName: updated.vendorBankName,
          bankAddress: updated.vendorBankAddress,
        },
        { rail: paymentMeans.rail, label: paymentMeans.label },
        updated.purposeCode
      );
      await appendEvent({
        requestId: id,
        eventType: 'payment_instruction_built',
        actor: 'system',
        comment: `${
          instruction.validationStatus === 'VALID'
            ? `Payment instruction built and validated for the ${instruction.rail} rail.`
            : instruction.validationStatus === 'INVALID'
              ? `Payment instruction built, but validation failed: ${(instruction.validationErrors as string[]).join('; ')}`
              : 'Payment instruction built; no rail-specific checksum applies to these details.'
        }${paymentMeans.label ? ` Payment means: ${paymentMeans.label}.` : ''}`,
      });
    }

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
