// Payer entities (§3 `payer_entities`): which Provectus legal entity pays a
// request. Detected from the invoice's bill-to line at upload; the FC and
// the Payment Officer can change it on the request page.
//
// Simplified for now: an entity is only a short name (legal name, country,
// tax ID and name variants come later), so detection matches on the words
// of that name — no tax-ID match and no fallback to the requester's entity
// (the design doc's `user_defaults` isn't built).

import type { PayerEntity, PaymentRequest } from '@prisma/client';
import type { CurrentUser } from './auth';
import { prisma } from './db';
import { canManageCostCentres } from './permissions';

export class PayerEntityInputError extends Error {}

// The lines that name the paying party on an invoice, in the languages
// the extractor already reads (English, Ukrainian, Russian) plus Polish.
const BUYER_LABEL =
  /^\s*(bill(?:ed)? to|invoice to|sold to|customer|client|buyer|payer|замовник|покупець|платник|заказчик|покупатель|плательщик|nabywca|płatnik)(?![\p{L}\p{N}])\s*[:\-–]?\s*(.*)$/iu;

// Legal-form words that don't tell entities apart ("Inc.", "ТОВ", "S.R.L.").
const LEGAL_FORMS = new Set(['inc', 'llc', 'ltd', 'corp', 'co', 'srl', 'sa', 'gmbh', 'тов', 'фоп', 'ооо', 'флп', 'пп', 'ат', 'прат']);

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/s\.\s*r\.\s*l\.?/g, 'srl')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((w) => (w === 'іт' || w === 'ит' ? 'it' : w)); // "ІТ" typed in Cyrillic
}

const distinctive = (name: string) => words(name).filter((w) => !LEGAL_FORMS.has(w));

// The entity named on the invoice's bill-to line, or null. Every
// distinctive word of an entity's name must appear on that line; when
// several match, the one with the most words wins ("Provectus IT Costa
// Rica S.R.L." over "Provectus IT, inc."), and a tie means "don't guess".
export function detectPayerEntity<T extends { id: string; name: string }>(invoiceText: string, entities: T[]): T | null {
  const lines = invoiceText.split('\n');
  const buyerText = lines
    .map((line, i) => {
      const m = line.match(BUYER_LABEL);
      if (!m) return null;
      return m[2].trim() ? m[2] : (lines[i + 1] ?? ''); // label alone on its line: the name is on the next one
    })
    .filter((t): t is string => t !== null)
    .join(' ');
  if (!buyerText) return null;
  const onInvoice = new Set(words(buyerText));

  let best: T | null = null;
  let bestSize = 0;
  let tie = false;
  for (const entity of entities) {
    const need = distinctive(entity.name);
    if (!need.length || !need.every((w) => onInvoice.has(w))) continue;
    if (need.length > bestSize) {
      best = entity;
      bestSize = need.length;
      tie = false;
    } else if (need.length === bestSize) {
      tie = true;
    }
  }
  return tie ? null : best;
}

// The FC from FC Review until the payment is made; the Payment Officer
// while it's to be paid. Not once it's paid or rejected.
export function canChangePayerEntity(
  user: CurrentUser,
  request: Pick<PaymentRequest, 'status' | 'paymentStatus'>
): boolean {
  const toBePaid = request.status === 'APPROVED' && request.paymentStatus === 'TO_BE_PAID';
  if (user.role === 'PAYMENT_OFFICER') return toBePaid;
  if (user.role === 'FINANCIAL_CONTROLLER') {
    return request.status === 'FC_REVIEW' || request.status === 'CFO_DECISION' || toBePaid;
  }
  return false;
}

export function listPayerEntities(): Promise<PayerEntity[]> {
  return prisma.payerEntity.findMany({ orderBy: { name: 'asc' } });
}

// Same people who maintain the cost-centre list (not specified by the
// design doc; simplified to that rule).
const MANAGE_DENIED = 'Only the Financial Controller, the CFO, the CEO or a Super Admin may manage payer entities';

export async function createPayerEntity(user: CurrentUser, nameRaw: string): Promise<PayerEntity> {
  if (!canManageCostCentres(user)) throw new PayerEntityInputError(MANAGE_DENIED);
  const name = nameRaw.trim();
  if (!name) throw new PayerEntityInputError('Enter the payer entity name');
  if (name.length > 120) throw new PayerEntityInputError('The name is too long (120 characters max)');
  const existing = await prisma.payerEntity.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
  if (existing) throw new PayerEntityInputError(`A payer entity named "${existing.name}" already exists`);
  return prisma.payerEntity.create({ data: { name } });
}

// Deactivated entities leave the dropdowns and detection; requests that
// already name one keep it.
export async function setPayerEntityActive(user: CurrentUser, id: string, active: boolean): Promise<PayerEntity> {
  if (!canManageCostCentres(user)) throw new PayerEntityInputError(MANAGE_DENIED);
  const entity = await prisma.payerEntity.findUnique({ where: { id } });
  if (!entity) throw new PayerEntityInputError('Payer entity not found');
  return prisma.payerEntity.update({ where: { id }, data: { active } });
}
