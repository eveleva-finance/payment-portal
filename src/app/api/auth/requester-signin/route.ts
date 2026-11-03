export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requesterQuickSignIn, createSession, AuthInputError } from '@/lib/auth';

// TEST MODE only (OPEN_REQUESTER_SIGNUP) — see requesterQuickSignIn.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.email !== 'string') {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  try {
    const user = await requesterQuickSignIn(body.email, typeof body.name === 'string' ? body.name : '');
    await createSession(user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
