export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { listConfig, updateConfig, ConfigEditError } from '@/lib/routingConfig';
import { requireApiUser, requireApiRole, AuthError } from '@/lib/auth';
import { ROUTING_CONFIG_ROLES } from '@/lib/permissions';

export async function GET() {
  try {
    await requireApiRole([...ROUTING_CONFIG_ROLES]);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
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
    const user = await requireApiUser();
    const version = await updateConfig(
      user,
      typeof body.reason === 'string' ? body.reason : '',
      typeof body.changes === 'object' && body.changes !== null ? body.changes : {}
    );
    return NextResponse.json(version, { status: 201 });
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    if (err instanceof ConfigEditError) {
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    throw err;
  }
}
