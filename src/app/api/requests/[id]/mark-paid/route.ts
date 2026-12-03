export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { markPaid, PaymentError } from '@/lib/statemachine';
import { getCurrentUser } from '@/lib/auth';
import { canMarkPaid } from '@/lib/permissions';

// The Payment Officer marks an approved request as paid, with the date the
// payment was made. Final — see markPaid() in statemachine.ts.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  if (!canMarkPaid(user)) {
    return NextResponse.json({ error: 'Only a Payment Officer may mark a request as paid' }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const paidOn = typeof body?.paidOn === 'string' ? body.paidOn.trim() : '';

  try {
    const updated = await markPaid({ requestId: id, paidOn, actor: user.name });
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof PaymentError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
}
