// Payer entities (§3 `payer_entities`): which Provectus legal entity pays a
// request. Detected from the invoice at upload; the FC and the Payment
// Officer can change it on the request page.
//
// Detection: the entity's tax ID anywhere in the invoice wins (only the
// buyer's own tax ID would be there); otherwise the bill-to line is
// matched by the words of the short name, the full legal name and the
// other spellings. Simplified: no fallback to the requester's entity (the
// design doc's `user_defaults` isn't built).

import type { PayerEntity, PaymentRequest } from '@prisma/client';
import type { CurrentUser } from './auth';
import { prisma } from './db';
import { canManagePayerEntities } from './permissions';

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

type Detectable = {
  id: string;
  name: string;
  legalName?: string | null;
  taxId?: string | null;
  aliases?: string[];
};

const digitsOf = (text: string) => text.replace(/\D/g, '');

// The entity whose tax ID appears in the invoice (digits only, so spaces
// and dashes don't matter; 6+ digits so a short number can't match by
// chance), or null when none or more than one does.
function byTaxId<T extends Detectable>(invoiceText: string, entities: T[]): T | null {
  const runs = new Set(invoiceText.match(/\d[\d \t-]{4,}\d/g)?.map(digitsOf) ?? []);
  const hits = entities.filter((e) => {
    const id = digitsOf(e.taxId ?? '');
    return id.length >= 6 && [...runs].some((run) => run.includes(id));
  });
  return hits.length === 1 ? hits[0] : null;
}

// The entity named on the invoice, or null. By tax ID first; otherwise
// every distinctive word of one of the entity's names must appear on the
// bill-to line; when several match, the one with the most words wins
// ("Provectus IT Costa Rica S.R.L." over "Provectus IT, inc."), and a tie
// means "don't guess".
export function detectPayerEntity<T extends Detectable>(invoiceText: string, entities: T[]): T | null {
  const fromTaxId = byTaxId(invoiceText, entities);
  if (fromTaxId) return fromTaxId;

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
    const names = [entity.name, entity.legalName ?? '', ...(entity.aliases ?? [])];
    const size = Math.max(
      0,
      ...names.map((n) => distinctive(n)).map((need) => (need.length && need.every((w) => onInvoice.has(w)) ? need.length : 0))
    );
    if (!size) continue;
    if (size > bestSize) {
      best = entity;
      bestSize = size;
      tie = false;
    } else if (size === bestSize) {
      tie = true;
    }
  }
  return tie ? null : best;
}

// What the tax ID is called where the entity is registered — shown next to
// the number. Only the countries Provectus has entities in; else "Tax ID".
export function taxIdLabel(entity: { name: string; country: string | null }): string {
  switch (entity.country) {
    case 'Ukraine':
      return /^\s*(ФОП|ФЛП)\b/i.test(entity.name) ? 'ІПН' : 'ЄДРПОУ';
    case 'United States':
      return 'EIN';
    case 'Canada':
      return 'BN';
    case 'Costa Rica':
      return 'Cédula jurídica';
    default:
      return 'Tax ID';
  }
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

const MANAGE_DENIED = 'Only the Financial Controller, the Payment Officer or a Super Admin may manage payer entities';

export interface PayerEntityInput {
  name: string;
  legalName: string | null;
  country: string | null;
  taxId: string | null;
  currency: string | null;
  address: string | null;
  vatStatus: string | null;
  aliases: string[];
  bankAccounts: string | null;
  signatory: string | null;
  code1c: string | null;
  notes: string | null;
}

// Text fields of the card and their length limits. Empty means "not known yet".
const TEXT_FIELDS = {
  legalName: ['Full legal name', 250],
  country: ['Country', 60],
  taxId: ['Tax ID', 40],
  address: ['Legal address', 300],
  vatStatus: ['VAT status', 120],
  bankAccounts: ['Bank accounts', 1000],
  signatory: ['Signatory', 120],
  code1c: ['1C code', 40],
  notes: ['Notes', 1000],
} as const;

// Validates a create/edit body into a PayerEntityInput (throws PayerEntityInputError).
export function parsePayerEntityInput(body: Record<string, unknown>): PayerEntityInput {
  const text = (key: string) => (typeof body[key] === 'string' ? (body[key] as string).trim() : '');
  const name = text('name');
  if (!name) throw new PayerEntityInputError('Enter the short name');
  if (name.length > 120) throw new PayerEntityInputError('The short name is too long (120 characters max)');

  const details = {} as Record<keyof typeof TEXT_FIELDS, string | null>;
  for (const [key, [label, max]] of Object.entries(TEXT_FIELDS) as [keyof typeof TEXT_FIELDS, [string, number]][]) {
    const value = text(key);
    if (value.length > max) throw new PayerEntityInputError(`${label} is too long (${max} characters max)`);
    details[key] = value || null;
  }

  const currency = text('currency').toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) {
    throw new PayerEntityInputError('Currency must be a three-letter code, e.g. UAH');
  }

  const aliasesRaw = Array.isArray(body.aliases) ? body.aliases : [];
  const aliases = [
    ...new Set(aliasesRaw.filter((a): a is string => typeof a === 'string').map((a) => a.trim()).filter(Boolean)),
  ];
  if (aliases.length > 20) throw new PayerEntityInputError('At most 20 other spellings');
  if (aliases.some((a) => a.length > 250)) throw new PayerEntityInputError('A spelling is too long (250 characters max)');

  return { name, ...details, currency: currency || null, aliases };
}

// Short name and tax ID each identify one entity (compared ignoring case;
// tax IDs by their digits, as detection reads them).
async function assertUnique(input: PayerEntityInput, exceptId?: string) {
  const others = await prisma.payerEntity.findMany({
    where: exceptId ? { id: { not: exceptId } } : {},
    select: { name: true, taxId: true },
  });
  const sameName = others.find((o) => o.name.toLowerCase() === input.name.toLowerCase());
  if (sameName) throw new PayerEntityInputError(`A payer entity named "${sameName.name}" already exists`);
  const digits = digitsOf(input.taxId ?? '');
  const sameTaxId = digits && others.find((o) => digitsOf(o.taxId ?? '') === digits);
  if (sameTaxId) throw new PayerEntityInputError(`"${sameTaxId.name}" already has this tax ID`);
}

export async function createPayerEntity(user: CurrentUser, input: PayerEntityInput): Promise<PayerEntity> {
  if (!canManagePayerEntities(user)) throw new PayerEntityInputError(MANAGE_DENIED);
  await assertUnique(input);
  return prisma.payerEntity.create({ data: input });
}

export async function updatePayerEntity(user: CurrentUser, id: string, input: PayerEntityInput): Promise<PayerEntity> {
  if (!canManagePayerEntities(user)) throw new PayerEntityInputError(MANAGE_DENIED);
  const entity = await prisma.payerEntity.findUnique({ where: { id } });
  if (!entity) throw new PayerEntityInputError('Payer entity not found');
  await assertUnique(input, id);
  return prisma.payerEntity.update({ where: { id }, data: input });
}

// Deactivated entities leave the dropdowns and detection; requests that
// already name one keep it.
export async function setPayerEntityActive(user: CurrentUser, id: string, active: boolean): Promise<PayerEntity> {
  if (!canManagePayerEntities(user)) throw new PayerEntityInputError(MANAGE_DENIED);
  const entity = await prisma.payerEntity.findUnique({ where: { id } });
  if (!entity) throw new PayerEntityInputError('Payer entity not found');
  return prisma.payerEntity.update({ where: { id }, data: { active } });
}
