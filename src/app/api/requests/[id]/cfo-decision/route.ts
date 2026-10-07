export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, TransitionError } from '@/lib/statemachine';
import { finalizeApprovedPayment } from '@/lib/paymentInstruction';
import { resolvePaymentMeans } from '@/lib/paymentMeans';
import { CFO_NAME } from '@/lib/roles';
import { isCfoOrActiveDeputy } from '@/lib/delegation';
import type { RequestStatus } from '@prisma/client';

type Action = 'release' | 'approve' | 'reject' | 'return';

const TARGET: Record<Action, RequestStatus> = {
  release: 'APPROVED',
  approve: 'APPROVED',
  reject: 'REJECTED',
  return: 'AWAITING_CONFIRMATION',
};

const EVENT_TYPE: Record<Action, string> = {
  release: 'cfo_released',
  approve: 'cfo_approved',
  reject: 'cfo_rejected',
  return: 'cfo_returned',
};

// §5 stage 3: the CFO's decision once a stage_triggers-equivalent signal
// fires (see src/lib/cfoTrigger.ts). §7 "The Deputy CFO sees the same
// console" — an activated deputy may act exactly like the CFO here (see
// src/lib/delegation.ts).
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

  const current = await prisma.paymentRequest.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (current.status !== 'CFO_DECISION') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — a CFO decision is not available` },
      { status: 409 }
    );
  }
  if (action === 'release' && current.cfoMode !== 'RELEASE') {
    return NextResponse.json({ error: 'This request requires CFO approval, not release' }, { status: 409 });
  }
  if (action === 'approve' && current.cfoMode !== 'APPROVAL') {
    return NextResponse.json({ error: 'This request only requires CFO release, not approval' }, { status: 409 });
  }

  const actor = typeof body?.actor === 'string' ? body.actor.trim() : '';
  if (!actor) {
    return NextResponse.json({ error: "Enter the CFO's name" }, { status: 400 });
  }
  if (!(await isCfoOrActiveDeputy(actor))) {
    return NextResponse.json(
      { error: `Only ${CFO_NAME}, the CFO (or an activated deputy), may act on this request` },
      { status: 403 }
    );
  }

  try {
    const updated = await transition({
      requestId: id,
      to: TARGET[action],
      actor,
      eventType: EVENT_TYPE[action],
      comment:
        comment ||
        (action === 'release' ? 'CFO released the payment' : action === 'approve' ? 'CFO approved the request' : undefined),
      data: action === 'reject' ? { rejectReason: comment } : undefined,
    });

    if (action === 'release' || action === 'approve') {
      const paymentMeans = resolvePaymentMeans(updated.currency);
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
