export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { setCostCentreOwner, removeCostCentreOwner, CostCentreInputError } from '@/lib/costCentres';
import { requireApiUser, AuthError } from '@/lib/auth';

// Change a cost centre's budget owner, or remove it ({ ownerUserId: null }).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body || (typeof body.ownerUserId !== 'string' && body.ownerUserId !== null)) {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  try {
    const user = await requireApiUser();
    const costCentre =
      body.ownerUserId === null ? await removeCostCentreOwner(user, id) : await setCostCentreOwner(user, id, body.ownerUserId);
    return NextResponse.json(costCentre);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof CostCentreInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
