export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { canChangePayerEntity } from '@/lib/payerEntities';
import { changePayerEntity, PaymentError } from '@/lib/statemachine';

// Set the request's payer entity — the FC or the Payment Officer, as the
// signed-in user (see canChangePayerEntity).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  const body = await req.json().catch(() => null);
  const payerEntityId = typeof body?.payerEntityId === 'string' ? body.payerEntityId.trim() : '';
  if (!payerEntityId) return NextResponse.json({ error: 'Choose the payer entity' }, { status: 400 });

  try {
    const updated = await changePayerEntity({
      requestId: id,
      payerEntityId,
      actor: user.name,
      allowed: (request) => canChangePayerEntity(user, request),
    });
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof PaymentError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
