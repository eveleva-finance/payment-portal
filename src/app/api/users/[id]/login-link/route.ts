export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { appOrigin } from '@/lib/appUrl';
import { requireApiRole, AuthError } from '@/lib/auth';
import { newLoginLinkFor, UserInputError } from '@/lib/users';

// Super Admin only: "Resend invitation" / "Send password reset" — mint a
// fresh set-password link for a user (and try to
// email it), returning the link itself so it can be passed on by hand.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireApiRole('SUPER_ADMIN');
    const { id } = await params;
    const result = await newLoginLinkFor(id, appOrigin(req));
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    if (err instanceof UserInputError) return NextResponse.json({ error: err.message }, { status: 400 });
    throw err;
  }
}
