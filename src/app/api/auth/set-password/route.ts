export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { setPasswordWithLink, createSession, AuthInputError } from '@/lib/auth';

// Accepting an invitation, or finishing "Forgot password?": sets the
// password, uses the link up, and signs this user in — replacing whoever
// was signed in in this browser (the /set-password page says so first).
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.token !== 'string' || typeof body.password !== 'string') {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  try {
    const user = await setPasswordWithLink(body.token, body.password);
    await createSession(user.id);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
