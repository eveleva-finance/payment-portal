export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { listMandates } from '@/lib/mandateMatch';
import { createMandate, MandateInputError } from '@/lib/mandates';
import { requireApiUser, AuthError } from '@/lib/auth';

export async function GET() {
  const mandates = await listMandates();
  return NextResponse.json(mandates);
}

function str(body: Record<string, unknown>, key: string): string {
  return typeof body[key] === 'string' ? (body[key] as string) : '';
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const user = await requireApiUser();
    const mandate = await createMandate(user, {
      name: str(body, 'name'),
      vendorName: str(body, 'vendorName'),
      currency: str(body, 'currency'),
      amount: str(body, 'amount'),
      tolerancePct: str(body, 'tolerancePct'),
      periodicity: str(body, 'periodicity'),
      maxDrawsPerPeriod: str(body, 'maxDrawsPerPeriod'),
      costCentreId: str(body, 'costCentreId'),
      validFrom: str(body, 'validFrom'),
      validTo: str(body, 'validTo'),
      approvalEvidence: str(body, 'approvalEvidence'),
    });
    return NextResponse.json(mandate, { status: 201 });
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
