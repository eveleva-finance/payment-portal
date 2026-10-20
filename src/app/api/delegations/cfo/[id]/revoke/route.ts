export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { revokeCfoDeputyActivation, DelegationInputError } from '@/lib/delegation';
import { requireApiUser, AuthError } from '@/lib/auth';

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const user = await requireApiUser();
    const activation = await revokeCfoDeputyActivation(id, user);
    return NextResponse.json(activation);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof DelegationInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
