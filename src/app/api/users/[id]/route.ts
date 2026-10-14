export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiRole, AuthError } from '@/lib/auth';
import { setUserActive, UserInputError } from '@/lib/users';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireApiRole('SUPER_ADMIN');

    const { id } = await params;
    const body = await req.json().catch(() => null);
    if (!body || typeof body.active !== 'boolean') {
      return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
    }

    const user = await setUserActive(id, body.active);
    return NextResponse.json(user);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof UserInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
