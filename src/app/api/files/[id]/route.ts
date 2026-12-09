export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getObject } from '@/lib/storage';
import { getCurrentUser } from '@/lib/auth';
import { canViewRequest } from '@/lib/permissions';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const request = await prisma.paymentRequest.findUnique({ where: { id } });
  // Same 404 as a missing request, so a hidden one's existence isn't given away.
  if (!request || !(await canViewRequest(user, request))) return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  if (!request.fileKey) return NextResponse.json({ error: 'This request was submitted without an invoice — there is no file' }, { status: 404 });

  const buffer = await getObject(request.fileKey);
  return new NextResponse(buffer as unknown as BodyInit, {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${encodeURIComponent(request.fileName ?? 'invoice.pdf')}"`,
      'Cache-Control': 'private, max-age=60',
    },
  });
}
