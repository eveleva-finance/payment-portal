export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { prisma } from '@/lib/db';
import { transition, appendEvent } from '@/lib/statemachine';
import { findNoInvoiceReason } from '@/lib/noInvoiceReasons';
import { getCurrentUser } from '@/lib/auth';

// §9a "The no-invoice route": no file, no extraction — the draft opens
// empty and the requester fills in every field by hand on the same
// confirmation screen the ordinary flow uses (see confirm/route.ts, which
// enforces the amount cap at that point — "a request whose amount is
// raised past the cap after the reason was chosen is returned to the
// requester").
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  const requesterName = user.name;
  const reasonCode = typeof body.reasonCode === 'string' ? body.reasonCode : '';
  const reason = findNoInvoiceReason(reasonCode);
  if (!reason) {
    return NextResponse.json({ error: 'Select a reason from the list' }, { status: 400 });
  }

  const note = typeof body.note === 'string' ? body.note.trim() : '';
  if (reason.requiresNote && !note) {
    return NextResponse.json(
      { error: `"${reason.label}" requires a note — what it is, and which FC agreed` },
      { status: 400 }
    );
  }

  const id = randomUUID();
  await prisma.paymentRequest.create({
    data: {
      id,
      status: 'EXTRACTING',
      requesterName,
      noInvoice: true,
      noInvoiceReasonCode: reason.code,
      noInvoiceNote: note || null,
    },
  });

  await appendEvent({
    requestId: id,
    eventType: 'no_invoice_selected',
    actor: requesterName,
    comment: `No-invoice route: ${reason.label}${note ? ` — ${note}` : ''}`,
  });

  const updated = await transition({
    requestId: id,
    to: 'AWAITING_CONFIRMATION',
    actor: 'system',
    eventType: 'extraction_completed',
    comment: 'No invoice to read — the draft opens empty. Fill in every field by hand.',
  });

  return NextResponse.json(updated, { status: 201 });
}
