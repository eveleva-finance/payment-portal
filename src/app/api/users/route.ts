export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiRole, AuthError } from '@/lib/auth';
import { listUsers, inviteUser, UserInputError } from '@/lib/users';
import { MailerError } from '@/lib/mailer';

export async function GET() {
  try {
    await requireApiRole('SUPER_ADMIN');
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
  const users = await listUsers();
  return NextResponse.json(users);
}

export async function POST(req: NextRequest) {
  try {
    const actor = await requireApiRole('SUPER_ADMIN');

    const body = await req.json().catch(() => null);
    if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

    const user = await inviteUser(
      typeof body.email === 'string' ? body.email : '',
      typeof body.name === 'string' ? body.name : '',
      typeof body.role === 'string' ? body.role : '',
      actor.name,
      new URL(req.url).origin
    );
    return NextResponse.json(user, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof UserInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    if (err instanceof MailerError) {
      return NextResponse.json({ error: `User was created, but ${err.message}` }, { status: 502 });
    }
    throw err;
  }
}
