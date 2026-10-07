// The only writer of PaymentRequest.status, mirroring §4 of the design doc:
// "a single transition() function is the only writer of requests.status".
// Every transition writes a request_events row in the same DB transaction,
// and the row is append-only (enforced by a trigger — see migration.sql).

import { Prisma, RequestStatus } from '@prisma/client';
import { prisma } from './db';

const ALLOWED: Record<RequestStatus, RequestStatus[]> = {
  EXTRACTING: ['AWAITING_CONFIRMATION'],
  AWAITING_CONFIRMATION: ['FC_REVIEW', 'OWNER_APPROVAL'],
  OWNER_APPROVAL: ['FC_REVIEW', 'REJECTED', 'AWAITING_CONFIRMATION'],
  // OWNER_APPROVAL here is §5's re-coding move: "an FC who re-codes sends
  // it to the correct owner" — see the 'recode' action in review/route.ts.
  FC_REVIEW: ['APPROVED', 'CFO_DECISION', 'REJECTED', 'AWAITING_CONFIRMATION', 'OWNER_APPROVAL'],
  CFO_DECISION: ['APPROVED', 'REJECTED', 'AWAITING_CONFIRMATION'],
  APPROVED: [],
  REJECTED: [],
};

export class TransitionError extends Error {}

interface TransitionOptions {
  requestId: string;
  to: RequestStatus;
  actor: string;
  eventType: string;
  comment?: string;
  data?: Prisma.PaymentRequestUpdateInput;
  changedFields?: Record<string, unknown>;
}

export async function transition(opts: TransitionOptions) {
  return prisma.$transaction(async (tx) => {
    // Locks the row for the duration of the transaction so two concurrent
    // actions on the same request serialize instead of racing.
    await tx.$executeRaw`SELECT id FROM payment_requests WHERE id = ${opts.requestId} FOR UPDATE`;
    const current = await tx.paymentRequest.findUniqueOrThrow({ where: { id: opts.requestId } });

    const allowed = ALLOWED[current.status] ?? [];
    if (!allowed.includes(opts.to)) {
      throw new TransitionError(
        `Transition ${current.status} -> ${opts.to} is not allowed for request ${opts.requestId}`
      );
    }

    const updated = await tx.paymentRequest.update({
      where: { id: opts.requestId },
      data: { ...opts.data, status: opts.to },
    });

    const seq = (await tx.requestEvent.count({ where: { requestId: opts.requestId } })) + 1;
    await tx.requestEvent.create({
      data: {
        requestId: opts.requestId,
        seq,
        eventType: opts.eventType,
        fromStatus: current.status,
        toStatus: opts.to,
        actor: opts.actor,
        comment: opts.comment,
        changedFields: opts.changedFields as Prisma.InputJsonValue | undefined,
      },
    });

    return updated;
  });
}

// For events that do not change status — e.g. "the requester edited a
// pre-filled field" or "extraction finished" — logged the same way so the
// journal reads as one continuous timeline.
export async function appendEvent(opts: {
  requestId: string;
  eventType: string;
  actor: string;
  comment?: string;
  changedFields?: Record<string, unknown>;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM payment_requests WHERE id = ${opts.requestId} FOR UPDATE`;
    const seq = (await tx.requestEvent.count({ where: { requestId: opts.requestId } })) + 1;
    return tx.requestEvent.create({
      data: {
        requestId: opts.requestId,
        seq,
        eventType: opts.eventType,
        actor: opts.actor,
        comment: opts.comment,
        changedFields: opts.changedFields as Prisma.InputJsonValue | undefined,
      },
    });
  });
}
