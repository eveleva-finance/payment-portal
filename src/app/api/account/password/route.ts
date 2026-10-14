export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser, setPassword, AuthError, AuthInputError } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const actor = await requireApiUser();

    const body = await req.json().catch(() => null);
    if (!body || typeof body.newPassword !== 'string') {
      return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
    }

    await setPassword(actor.id, body.newPassword, typeof body.currentPassword === 'string' ? body.currentPassword : undefined);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof AuthInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
