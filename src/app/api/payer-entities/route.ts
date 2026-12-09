export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser, AuthError } from '@/lib/auth';
import { createPayerEntity, PayerEntityInputError } from '@/lib/payerEntities';

// Add a payer entity (see createPayerEntity for who may).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  try {
    const user = await requireApiUser();
    const entity = await createPayerEntity(user, typeof body.name === 'string' ? body.name : '');
    return NextResponse.json(entity, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof PayerEntityInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
