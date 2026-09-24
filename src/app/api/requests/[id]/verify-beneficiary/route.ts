export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyBeneficiary } from '@/lib/beneficiary';
import { appendEvent } from '@/lib/statemachine';

// Phase 2: a stand-in for the Vendor Administrator role verifying a new or
// changed beneficiary record (§6a/§6b, simplified from evidence + a second
// verifier down to one confirming action for this demo).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);

  const request = await prisma.paymentRequest.findUnique({
    where: { id },
    include: { beneficiary: true },
  });
  if (!request) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (request.status !== 'FC_REVIEW') {
    return NextResponse.json(
      { error: `Request is in status "${request.status}" — beneficiary verification is not available` },
      { status: 409 }
    );
  }
  if (!request.beneficiary) {
    return NextResponse.json({ error: 'This request has no beneficiary record to verify' }, { status: 409 });
  }
  if (request.beneficiary.verified) {
    return NextResponse.json({ error: 'This beneficiary is already verified' }, { status: 409 });
  }

  const actor = typeof body?.actor === 'string' && body.actor.trim() ? body.actor.trim() : 'Vendor Administrator';

  const beneficiary = await verifyBeneficiary(request.beneficiary.id, actor);

  await appendEvent({
    requestId: id,
    eventType: 'beneficiary_verified',
    actor,
    comment: `Verified bank details for ${beneficiary.vendorName} (${beneficiary.iban ?? beneficiary.accountNumber ?? 'no account on file'})`,
  });

  return NextResponse.json({ beneficiary });
}
