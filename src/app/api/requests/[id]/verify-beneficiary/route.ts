export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { verifyBeneficiary, secondVerifyBeneficiary } from '@/lib/beneficiary';
import { appendEvent } from '@/lib/statemachine';
import { needsSecondVerifier } from '@/lib/roles';
import { getCurrentUser } from '@/lib/auth';
import { isRequesterOf } from '@/lib/permissions';
import { getConfigValue } from '@/lib/routingConfig';

// Phase 2: the Vendor Administrator (§6a/§6b) verifying a new or changed
// beneficiary record. Above `vendor_two_verifier_threshold_usd` this takes
// two calls to this same endpoint from two different administrators
// — the first call records the first verification, the second (once a
// first exists) records the second.
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (user.role !== 'VENDOR_ADMINISTRATOR') {
    return NextResponse.json({ error: 'Only a Vendor Administrator may verify a beneficiary' }, { status: 403 });
  }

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

  const actor = user.name;
  // §6b segregation of duties: the Vendor Administrator must be independent
  // of this request's requester (and of its FC — a different role, so
  // that holds by construction).
  if (isRequesterOf(user, request)) {
    return NextResponse.json(
      { error: "The Vendor Administrator must be independent of this request's requester" },
      { status: 409 }
    );
  }

  const beneficiary = request.beneficiary;
  const verifierThreshold = await getConfigValue<number>('vendor_two_verifier_threshold_usd');
  const requiresSecond = needsSecondVerifier(request.amount?.toString() ?? null, verifierThreshold);

  if (!beneficiary.verified) {
    const updated = await verifyBeneficiary(beneficiary.id, actor);
    await appendEvent({
      requestId: id,
      eventType: 'beneficiary_verified',
      actor,
      comment: `Verified bank details for ${updated.vendorName} (${updated.iban ?? updated.accountNumber ?? 'no account on file'})`,
    });
    return NextResponse.json({ beneficiary: updated });
  }

  if (!requiresSecond || beneficiary.secondVerifiedBy) {
    return NextResponse.json({ error: 'This beneficiary is already verified' }, { status: 409 });
  }

  if (actor.toLowerCase() === beneficiary.verifiedBy?.toLowerCase()) {
    return NextResponse.json(
      {
        error: `This request is at or above $${verifierThreshold.toLocaleString(
          'en-US'
        )} — the second verifier must be a different Vendor Administrator than the first`,
      },
      { status: 409 }
    );
  }

  const updated = await secondVerifyBeneficiary(beneficiary.id, actor);
  await appendEvent({
    requestId: id,
    eventType: 'beneficiary_second_verified',
    actor,
    comment: `Second verification of bank details for ${updated.vendorName}, independently confirming ${beneficiary.verifiedBy}'s check`,
  });
  return NextResponse.json({ beneficiary: updated });
}
