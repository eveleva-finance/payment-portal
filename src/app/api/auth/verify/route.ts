export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { verifyLoginToken, createSession, AuthInputError } from '@/lib/auth';

// Relative Location on purpose: behind Render's proxy req.url is the
// internal address, so an absolute redirect built from it sends the
// browser to https://localhost:10000.
function redirectTo(path: string) {
  return new NextResponse(null, { status: 307, headers: { Location: path } });
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  if (!token) return redirectTo('/login?error=Missing+login+token');

  try {
    const user = await verifyLoginToken(token);
    await createSession(user.id);
    return redirectTo('/');
  } catch (err) {
    const message = err instanceof AuthInputError ? err.message : 'Could not verify this login link';
    return redirectTo(`/login?error=${encodeURIComponent(message)}`);
  }
}
