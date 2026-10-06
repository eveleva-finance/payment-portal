export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { listCostCentres, createCostCentre, CostCentreInputError } from '@/lib/costCentres';

export async function GET() {
  const costCentres = await listCostCentres();
  return NextResponse.json(costCentres);
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const costCentre = await createCostCentre(
      typeof body.name === 'string' ? body.name : '',
      typeof body.ownerName === 'string' ? body.ownerName : ''
    );
    return NextResponse.json(costCentre, { status: 201 });
  } catch (err) {
    if (err instanceof CostCentreInputError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
