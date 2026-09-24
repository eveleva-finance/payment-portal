export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, TransitionError } from '@/lib/statemachine';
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

  const current = await prisma.paymentRequest.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (current.status !== 'FC_REVIEW') {
    return NextResponse.json(
      { error: `Request is in status "${current.status}" — controller review is not available` },
      { status: 409 }
    );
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
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
