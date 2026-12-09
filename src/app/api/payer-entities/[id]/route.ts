export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser, AuthError } from '@/lib/auth';
import { setPayerEntityActive, PayerEntityInputError } from '@/lib/payerEntities';

// Activate or deactivate a payer entity ({ active: boolean }).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body.active !== 'boolean') {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }
  try {
    const user = await requireApiUser();
    const entity = await setPayerEntityActive(user, id, body.active);
    return NextResponse.json(entity);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof PayerEntityInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
