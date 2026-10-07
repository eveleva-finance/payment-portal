export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { listConfig, updateConfig, ConfigEditError } from '@/lib/routingConfig';

export async function GET() {
  const [config, history] = await Promise.all([
    listConfig(),
    prisma.configVersion.findMany({ orderBy: { id: 'desc' }, take: 20 }),
  ]);
  return NextResponse.json({ config, history });
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Malformed request body' }, { status: 400 });

  try {
    const version = await updateConfig(
      typeof body.actor === 'string' ? body.actor : '',
      typeof body.reason === 'string' ? body.reason : '',
      typeof body.changes === 'object' && body.changes !== null ? body.changes : {}
    );
    return NextResponse.json(version, { status: 201 });
  } catch (err) {
    if (err instanceof ConfigEditError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
