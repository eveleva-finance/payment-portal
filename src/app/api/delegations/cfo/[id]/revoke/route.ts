export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { revokeCfoDeputyActivation, DelegationInputError } from '@/lib/delegation';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const activation = await revokeCfoDeputyActivation(id, typeof body.actor === 'string' ? body.actor : '');
    return NextResponse.json(activation);
  } catch (err) {
    if (err instanceof DelegationInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
