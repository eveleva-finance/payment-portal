export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, createHash } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { putObject } from '@/lib/storage';
import { extractInvoice } from '@/lib/extract';
import { transition, appendEvent } from '@/lib/statemachine';
import { getCurrentUser } from '@/lib/auth';
import { detectPayerEntity } from '@/lib/payerEntities';
import { visibleRequestsWhere } from '@/lib/permissions';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });
  const visible = await visibleRequestsWhere(user);
  const requests = await prisma.paymentRequest.findMany({ where: visible ?? undefined, orderBy: { number: 'desc' } });
  return NextResponse.json(requests);
}

export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'Not signed in' }, { status: 401 });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected multipart/form-data with a file field' }, { status: 400 });
  }

  const file = form.get('file');
  // Anyone signed in may raise a request — always as themselves.
  const requesterName = user.name;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Attach a PDF invoice file' }, { status: 400 });
  }
  const looksLikePdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!looksLikePdf) {
    return NextResponse.json({ error: 'Only PDF files are supported' }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'The file is empty' }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: 'File is over 15 MB — too large for this demo' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash('sha256').update(buffer).digest('hex');
  const duplicate = await prisma.paymentRequest.findFirst({ where: { fileSha256: sha256 } });

  const id = randomUUID();
  const key = `invoices/${id}.pdf`;
  await putObject(key, buffer, 'application/pdf');

  await prisma.paymentRequest.create({
    data: {
      id,
      status: 'EXTRACTING',
      fileKey: key,
      fileName: file.name,
      fileBytes: buffer.byteLength,
      fileSha256: sha256,
      requesterName,
    },
  });

  await appendEvent({
    requestId: id,
    eventType: 'invoice_attached',
    actor: requesterName,
    comment: duplicate
      ? `A file with identical content was already uploaded on request #${duplicate.number} — possible duplicate payment`
      : undefined,
  });

  let updated;
  try {
    const { text, fields, confidence } = await extractInvoice(buffer);
    const payerEntity = detectPayerEntity(text, await prisma.payerEntity.findMany({ where: { active: true } }));

    updated = await transition({
      requestId: id,
      to: 'AWAITING_CONFIRMATION',
      actor: 'system',
      eventType: 'extraction_completed',
      comment: 'Fields extracted from the PDF text layer and pre-filled. Review before confirming.',
      data: {
        vendorName: fields.vendorName,
        vendorTaxId: fields.vendorTaxId,
        vendorIban: fields.vendorIban,
        vendorAccountNumber: fields.vendorAccountNumber,
        vendorSwift: fields.vendorSwift,
        vendorBankCode: fields.vendorBankCode,
        vendorBankName: fields.vendorBankName,
        vendorBankAddress: fields.vendorBankAddress,
        invoiceNumber: fields.invoiceNumber,
        invoiceDate: fields.invoiceDate ? new Date(fields.invoiceDate) : null,
        dueDate: fields.dueDate ? new Date(fields.dueDate) : null,
        amount: fields.amount,
        currency: fields.currency,
        description: fields.description,
        payerEntity: payerEntity ? { connect: { id: payerEntity.id } } : undefined,
        extractionRaw: fields as unknown as Prisma.InputJsonValue,
        extractionConfidence: confidence as unknown as Prisma.InputJsonValue,
      },
      changedFields: { extracted: fields, payerEntity: payerEntity?.name ?? null },
    });
  } catch (err) {
    // A PDF with no readable text layer (e.g. a scan) — the request still
    // reaches the confirmation screen, just empty, per §4: extraction
    // "passes" on any outcome except a file that isn't a payment document.
    updated = await transition({
      requestId: id,
      to: 'AWAITING_CONFIRMATION',
      actor: 'system',
      eventType: 'extraction_completed',
      comment:
        "Couldn't read the PDF's text layer (likely a scan). Fields were not pre-filled — enter them manually.",
    });
    console.error('extraction failed for', id, err);
  }

  return NextResponse.json(updated, { status: 201 });
}
