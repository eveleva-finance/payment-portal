export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { setMandateStatus, MandateInputError } from '@/lib/mandates';

// §5: "a CFO who suspends a mandate is asking to see those payments" —
// suspend/reactivate is the CFO's call alone, same gate as CFO Decision.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  const status = body.status === 'SUSPENDED' ? 'SUSPENDED' : body.status === 'ACTIVE' ? 'ACTIVE' : null;
  if (!status) return NextResponse.json({ error: 'status must be ACTIVE or SUSPENDED' }, { status: 400 });

  try {
    const mandate = await setMandateStatus(id, typeof body.actor === 'string' ? body.actor : '', status);
    return NextResponse.json(mandate);
  } catch (err) {
    if (err instanceof MandateInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
