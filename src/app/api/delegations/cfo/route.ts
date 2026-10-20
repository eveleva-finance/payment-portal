export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { createCfoDeputyActivation, listCfoDeputyActivations, DelegationInputError } from '@/lib/delegation';
import { requireApiUser, AuthError } from '@/lib/auth';

export async function GET() {
  const activations = await listCfoDeputyActivations();
  return NextResponse.json(activations);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const user = await requireApiUser();
    const activation = await createCfoDeputyActivation(user, {
      mode: body.mode === 'ABSENCE' ? 'ABSENCE' : 'STANDING',
      startsOn: typeof body.startsOn === 'string' ? body.startsOn : '',
      endsOn: typeof body.endsOn === 'string' ? body.endsOn : '',
      reason: typeof body.reason === 'string' ? body.reason : '',
    });
    return NextResponse.json(activation, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof DelegationInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
