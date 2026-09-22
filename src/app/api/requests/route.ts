export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { randomUUID, createHash } from 'crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { putObject } from '@/lib/storage';
import { extractInvoice } from '@/lib/extract';
import { transition, appendEvent } from '@/lib/statemachine';

export async function GET() {
  const requests = await prisma.paymentRequest.findMany({ orderBy: { number: 'desc' } });
  return NextResponse.json(requests);
}

export async function POST(req: NextRequest) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Ожидается multipart/form-data с полем file' }, { status: 400 });
  }

  const file = form.get('file');
  const requesterName = ((form.get('requesterName') as string) || 'Демо-заявитель').trim() || 'Демо-заявитель';

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Нужно прикрепить PDF-файл счёта' }, { status: 400 });
  }
  const looksLikePdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  if (!looksLikePdf) {
    return NextResponse.json({ error: 'Поддерживаются только PDF-файлы' }, { status: 400 });
  }
  if (file.size === 0) {
    return NextResponse.json({ error: 'Файл пустой' }, { status: 400 });
  }
  if (file.size > 15 * 1024 * 1024) {
    return NextResponse.json({ error: 'Файл больше 15 МБ — для демо это слишком много' }, { status: 400 });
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
      ? `Файл с таким же содержимым уже был загружен в заявке №${duplicate.number} — возможен повторный платёж`
      : undefined,
  });

  let updated;
  try {
    const { fields, confidence } = await extractInvoice(buffer);

    updated = await transition({
      requestId: id,
      to: 'AWAITING_CONFIRMATION',
      actor: 'система',
      eventType: 'extraction_completed',
      comment: 'Поля распознаны из текстового слоя PDF и предзаполнены. Проверьте перед подтверждением.',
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
        extractionRaw: fields as unknown as Prisma.InputJsonValue,
        extractionConfidence: confidence as unknown as Prisma.InputJsonValue,
      },
      changedFields: { extracted: fields },
    });
  } catch (err) {
    // A PDF with no readable text layer (e.g. a scan) — the request still
    // reaches the confirmation screen, just empty, per §4: extraction
    // "passes" on any outcome except a file that isn't a payment document.
    updated = await transition({
      requestId: id,
      to: 'AWAITING_CONFIRMATION',
      actor: 'система',
      eventType: 'extraction_completed',
      comment:
        'Не удалось прочитать текстовый слой PDF (вероятно, это скан). Поля не предзаполнены — заполните вручную.',
    });
    console.error('extraction failed for', id, err);
  }

  return NextResponse.json(updated, { status: 201 });
}
