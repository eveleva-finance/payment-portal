export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { createOwnerDelegation, listOwnerDelegations, DelegationInputError } from '@/lib/delegation';
import { requireApiUser, AuthError } from '@/lib/auth';

export async function GET() {
  const delegations = await listOwnerDelegations();
  return NextResponse.json(delegations);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const user = await requireApiUser();
    const delegation = await createOwnerDelegation(user, {
      toUserId: typeof body.toUserId === 'string' ? body.toUserId : '',
      costCentreId: typeof body.costCentreId === 'string' ? body.costCentreId : '',
      startsOn: typeof body.startsOn === 'string' ? body.startsOn : '',
      endsOn: typeof body.endsOn === 'string' ? body.endsOn : '',
    });
    return NextResponse.json(delegation, { status: 201 });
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
