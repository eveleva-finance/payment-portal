// The only writer of PaymentRequest.status, mirroring §4 of the design doc:
// "a single transition() function is the only writer of requests.status".
// Every transition writes a request_events row in the same DB transaction,
// and the row is append-only (enforced by a trigger — see migration.sql).

import { PaymentStatus, Prisma, RequestStatus } from '@prisma/client';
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
      // Approval starts the payment step: "To be paid" until a Payment
      // Officer marks it paid (markPaid below).
      data: { ...opts.data, status: opts.to, ...(opts.to === 'APPROVED' && { paymentStatus: 'TO_BE_PAID' }) },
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

export class PaymentError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409
  ) {
    super(message);
  }
}

const isoDate = (d: Date) => d.toISOString().slice(0, 10);

// The Payment Officer's "Mark as paid": the only writer of paymentStatus
// PAID, final (there's no way back, same as an approval), logged in the
// journal in the same transaction. Not a status change — the request stays
// APPROVED. `paidOn` is a YYYY-MM-DD date that can't be in the future or
// before the approval. The server doesn't know the user's time zone, so both
// bounds allow for any zone (UTC−12 … UTC+14) rather than reject a date that
// is "today" where the user is.
export async function markPaid(opts: { requestId: string; paidOn: string; actor: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.paidOn) || Number.isNaN(new Date(opts.paidOn).getTime())) {
    throw new PaymentError('Enter the date the payment was made', 400);
  }
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM payment_requests WHERE id = ${opts.requestId} FOR UPDATE`;
    const current = await tx.paymentRequest.findUnique({ where: { id: opts.requestId } });
    if (!current) throw new PaymentError('Request not found', 409);
    if (current.status !== 'APPROVED' || current.paymentStatus !== 'TO_BE_PAID') {
      throw new PaymentError(
        current.paymentStatus === 'PAID' ? 'This request is already marked as paid' : 'Only an approved request can be marked as paid',
        409
      );
    }
    const approval = await tx.requestEvent.findFirst({
      where: { requestId: opts.requestId, toStatus: 'APPROVED' },
      orderBy: { seq: 'desc' },
    });
    const now = Date.now();
    if (opts.paidOn > isoDate(new Date(now + 14 * 60 * 60 * 1000))) {
      throw new PaymentError('The payment date can’t be in the future', 400);
    }
    if (approval && opts.paidOn < isoDate(new Date(approval.occurredAt.getTime() - 12 * 60 * 60 * 1000))) {
      throw new PaymentError(`The payment date can’t be before the approval (${isoDate(approval.occurredAt)})`, 400);
    }

    const updated = await tx.paymentRequest.update({
      where: { id: opts.requestId },
      data: { paymentStatus: 'PAID', paidOn: new Date(opts.paidOn), paidBy: opts.actor },
    });
    const seq = (await tx.requestEvent.count({ where: { requestId: opts.requestId } })) + 1;
    await tx.requestEvent.create({
      data: {
        requestId: opts.requestId,
        seq,
        eventType: 'paid',
        actor: opts.actor,
        comment: `Payment made on ${opts.paidOn}.`,
      },
    });
    return updated;
  });
}

// Changing a request's payer entity (src/lib/payerEntities.ts): the update
// and its journal row in one transaction, with the right to change it
// re-checked under the row lock so it can't race a status change. Not a
// status change. Simplification: unlike §9's "Approved is immutable in its
// financial fields", a change while the payment is pending doesn't void
// the approvals — it's journalled instead.
export async function changePayerEntity(opts: {
  requestId: string;
  payerEntityId: string;
  actor: string;
  allowed: (request: { status: RequestStatus; paymentStatus: PaymentStatus | null }) => boolean;
}) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT id FROM payment_requests WHERE id = ${opts.requestId} FOR UPDATE`;
    const current = await tx.paymentRequest.findUnique({ where: { id: opts.requestId }, include: { payerEntity: true } });
    if (!current) throw new PaymentError('Request not found', 409);
    if (!opts.allowed(current)) throw new PaymentError('You can’t change the payer entity of this request now', 409);
    const next = await tx.payerEntity.findUnique({ where: { id: opts.payerEntityId } });
    if (!next || !next.active) throw new PaymentError('Choose an active payer entity', 400);
    if (current.payerEntityId === next.id) return current;

    const updated = await tx.paymentRequest.update({ where: { id: opts.requestId }, data: { payerEntityId: next.id } });
    const seq = (await tx.requestEvent.count({ where: { requestId: opts.requestId } })) + 1;
    await tx.requestEvent.create({
      data: {
        requestId: opts.requestId,
        seq,
        eventType: 'payer_entity_changed',
        actor: opts.actor,
        changedFields: { payerEntity: { from: current.payerEntity?.name ?? null, to: next.name } },
      },
    });
    return updated;
  });
}
