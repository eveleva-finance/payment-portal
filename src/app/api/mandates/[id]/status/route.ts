export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { setMandateStatus, signOffMandate, MandateInputError } from '@/lib/mandates';
import { requireApiUser, AuthError } from '@/lib/auth';

// The CFO's calls on a mandate: sign off a PENDING_CFO one (ACTIVE), or
// §5's "a CFO who suspends a mandate is asking to see those payments" —
// suspend/reactivate. Same gate as CFO Decision.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  const action = body.action === 'signoff' ? 'signoff' : null;
  const status = body.status === 'SUSPENDED' ? 'SUSPENDED' : body.status === 'ACTIVE' ? 'ACTIVE' : null;
  if (!action && !status) {
    return NextResponse.json({ error: 'Send action "signoff", or status ACTIVE or SUSPENDED' }, { status: 400 });
  }

  try {
    const user = await requireApiUser();
    const mandate = action ? await signOffMandate(id, user) : await setMandateStatus(id, user, status!);
    return NextResponse.json(mandate);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof MandateInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
