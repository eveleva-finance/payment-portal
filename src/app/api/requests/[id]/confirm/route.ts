export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { transition, TransitionError } from '@/lib/statemachine';

const EDITABLE_TEXT_FIELDS = [
  'vendorName',
  'vendorTaxId',
  'vendorIban',
  'vendorAccountNumber',
  'vendorSwift',
  'vendorBankCode',
  'vendorBankName',
  'vendorBankAddress',
  'invoiceNumber',
  'currency',
  'description',
] as const;

const EDITABLE_DATE_FIELDS = ['invoiceDate', 'dueDate'] as const;

function asNullableString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length ? trimmed : null;
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Некорректное тело запроса' }, { status: 400 });

  const current = await prisma.paymentRequest.findUnique({ where: { id } });
  if (!current) return NextResponse.json({ error: 'Заявка не найдена' }, { status: 404 });
  if (current.status !== 'AWAITING_CONFIRMATION') {
    return NextResponse.json(
      { error: `Заявка в статусе "${current.status}" — подтверждение недоступно` },
      { status: 409 }
    );
  }

  const amountRaw = asNullableString(body.amount);
  if (!amountRaw || Number.isNaN(Number.parseFloat(amountRaw)) || Number.parseFloat(amountRaw) <= 0) {
    return NextResponse.json({ error: 'Сумма должна быть положительным числом' }, { status: 400 });
  }
  const currency = asNullableString(body.currency);
  if (!currency || !/^[A-Z]{3}$/.test(currency)) {
    return NextResponse.json({ error: 'Валюта должна быть в формате ISO-кода из 3 букв, например USD' }, { status: 400 });
  }
  if (!asNullableString(body.vendorName)) {
    return NextResponse.json({ error: 'Укажите поставщика' }, { status: 400 });
  }

  const data: Record<string, unknown> = { amount: amountRaw, currency };
  const changedFields: Record<string, { from: unknown; to: unknown }> = {};

  for (const key of EDITABLE_TEXT_FIELDS) {
    if (key === 'currency') continue;
    const next = asNullableString(body[key]);
    data[key] = next;
    const prev = (current as unknown as Record<string, unknown>)[key];
    if ((prev ?? null) !== next) changedFields[key] = { from: prev ?? null, to: next };
  }
  {
    const prevCurrency = current.currency;
    if ((prevCurrency ?? null) !== currency) changedFields.currency = { from: prevCurrency ?? null, to: currency };
  }
  {
    const prevAmount = current.amount ? current.amount.toString() : null;
    if (prevAmount !== amountRaw) changedFields.amount = { from: prevAmount, to: amountRaw };
  }

  for (const key of EDITABLE_DATE_FIELDS) {
    const raw = asNullableString(body[key]);
    const next = raw ? new Date(raw) : null;
    data[key] = next;
    const prev = (current as unknown as Record<string, Date | null>)[key];
    const prevIso = prev ? prev.toISOString().slice(0, 10) : null;
    if (prevIso !== raw) changedFields[key] = { from: prevIso, to: raw };
  }

  const actor = asNullableString(body.actor) || current.requesterName;

  try {
    const updated = await transition({
      requestId: id,
      to: 'FC_REVIEW',
      actor,
      eventType: 'confirmed',
      comment: 'Заявитель проверил предзаполненные поля, при необходимости исправил их и подтвердил заявку',
      data,
      changedFields: Object.keys(changedFields).length ? changedFields : undefined,
    });
    return NextResponse.json(updated);
  } catch (err) {
    if (err instanceof TransitionError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    throw err;
  }
}
