export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiRole, AuthError } from '@/lib/auth';
import { setUserActive, changeUserRole, cancelInvitation, UserInputError } from '@/lib/users';

// Super Admin only. { active } deactivates/reactivates; { role,
// costCentreIds } changes the role (and hands a Budget Owner departments).
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireApiRole('SUPER_ADMIN');

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (body && typeof body.active === 'boolean') {
      return NextResponse.json(await setUserActive(actor, id, body.active));
    }
    if (body && typeof body.role === 'string') {
      const ids = Array.isArray(body.costCentreIds)
        ? body.costCentreIds.filter((v: unknown): v is string => typeof v === 'string')
        : [];
      return NextResponse.json(await changeUserRole(actor, id, body.role, ids));
    }
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof UserInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}

// Cancel an invitation that hasn't been accepted yet.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const actor = await requireApiRole('SUPER_ADMIN');
    const { id } = await params;
    await cancelInvitation(actor, id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof UserInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
