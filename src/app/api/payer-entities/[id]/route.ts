export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser, AuthError } from '@/lib/auth';
import {
  parsePayerEntityInput,
  setPayerEntityActive,
  updatePayerEntity,
  PayerEntityInputError,
} from '@/lib/payerEntities';

// Either activate / deactivate ({ active: boolean }) or save the card's
// fields ({ name, legalName, country, … }) — see src/lib/payerEntities.ts.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }
  try {
    const user = await requireApiUser();
    const entity =
      'active' in body
        ? typeof body.active === 'boolean'
          ? await setPayerEntityActive(user, id, body.active)
          : null
        : await updatePayerEntity(user, id, parsePayerEntityInput(body));
    if (!entity) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
    return NextResponse.json(entity);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof PayerEntityInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
