export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, TransitionError } from '@/lib/statemachine';
import { findActiveOwnerDelegate } from '@/lib/delegation';
import type { RequestStatus } from '@prisma/client';

type Action = 'approve' | 'reject' | 'return';

const TARGET: Record<Action, RequestStatus> = {
  approve: 'FC_REVIEW',
  reject: 'REJECTED',
  return: 'AWAITING_CONFIRMATION',
};

const EVENT_TYPE: Record<Action, string> = {
  approve: 'owner_approved',
  reject: 'owner_rejected',
  return: 'owner_returned',
};

// §5 stage 1: the budget owner for the request's cost centre decides
// whether Provectus wants to spend this money at all, before the FC
// checks coding, the beneficiary and the payment instruction. §7
// "Delegation": an active delegate for this owner/cost centre may act in
// their place — see src/lib/delegation.ts.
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
    include: { costCentre: true },
  });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (current.status !== 'OWNER_APPROVAL') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — owner approval is not available` },
      { status: 409 }
    );
  }
  if (!current.costCentre) {
    return NextResponse.json({ error: 'This request has no cost centre to approve against' }, { status: 409 });
  }

  const actor = typeof body?.actor === 'string' ? body.actor.trim() : '';
  if (!actor) {
    return NextResponse.json({ error: "Enter the budget owner's name" }, { status: 400 });
  }
  const isOwner = actor.toLowerCase() === current.costCentre.ownerName.toLowerCase();
  const delegation = isOwner ? null : await findActiveOwnerDelegate(current.costCentre, actor);
  if (!isOwner && !delegation) {
    return NextResponse.json(
      {
        error: `Only ${current.costCentre.ownerName}, the budget owner for ${current.costCentre.name} (or an active delegate), may act on this request`,
      },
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
        (comment || (action === 'approve' ? 'Budget owner approved the request' : '')) +
        (delegation ? ` (acting as delegate for ${current.costCentre.ownerName})` : ''),
      data: action === 'reject' ? { rejectReason: comment } : undefined,
    });

    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
