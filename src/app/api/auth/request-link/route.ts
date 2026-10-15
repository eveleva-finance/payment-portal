export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requestLoginLink, AuthInputError } from '@/lib/auth';
import { MailerError } from '@/lib/mailer';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body.email !== 'string') {
    return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });
  }

  try {
    await requestLoginLink(body.email, new URL(req.url).origin);
    return NextResponse.json({ ok: true });
  } catch (err) {
    if (err instanceof AuthInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    if (err instanceof MailerError) {
      return NextResponse.json({ error: err.message }, { status: 502 });
    }
    throw err;
  }
}
