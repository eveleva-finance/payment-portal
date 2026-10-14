export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { verifyLoginToken, createSession, AuthInputError } from '@/lib/auth';

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('token');
  if (!token) {
    return NextResponse.redirect(new URL('/login?error=Missing+login+token', req.url));
  }

  try {
    const user = await verifyLoginToken(token);
    await createSession(user.id);
    return NextResponse.redirect(new URL('/', req.url));
  } catch (err) {
    const message = err instanceof AuthInputError ? err.message : 'Could not verify this login link';
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(message)}`, req.url));
  }
}
