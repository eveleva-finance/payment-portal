// Phase 2 (demo slice): builds the immutable payment-instruction snapshot
// on approval and runs real, self-contained per-rail checksum validation —
// no external service, mirroring the design doc's "IBAN, NRB and ABA
// checksum cases covered by fixtures" acceptance criterion (§12), scoped
// down to the two checks that are simple, well-documented algorithms:
// IBAN (ISO 7064 MOD 97-10) and the US ABA routing-number checksum.

import { Prisma, type ValidationStatus, type MandateState } from '@prisma/client';
import { prisma } from './db';
import { appendEvent } from './statemachine';
import { claimMandateDraw } from './mandateMatch';

export interface CreditorDetails {
  vendorName: string;
  iban: string | null;
  accountNumber: string | null;
  swift: string | null;
  bankCode: string | null;
  bankName: string | null;
  bankAddress: string | null;
}

export interface ValidationResult {
  rail: 'iban' | 'local' | 'unknown';
  status: ValidationStatus;
  errors: string[];
}

// ISO 7064 MOD 97-10, the checksum every IBAN must satisfy.
export function isValidIban(raw: string): boolean {
  const iban = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;

  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const digits = rearranged.replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));

  // mod 97 over a huge number, done in chunks to stay within safe integer range.
  let remainder = 0;
  for (let i = 0; i < digits.length; i += 7) {
    remainder = Number.parseInt(remainder.toString() + digits.slice(i, i + 7), 10) % 97;
  }
  return remainder === 1;
}

// The standard US ABA routing-number check digit formula.
export function isValidAbaRoutingNumber(raw: string): boolean {
  const aba = raw.replace(/\s+/g, '');
  if (!/^\d{9}$/.test(aba)) return false;
  const d = aba.split('').map(Number);
  const sum =
    3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + 1 * (d[2] + d[5] + d[8]);
  return sum % 10 === 0;
}

function isPlausibleSwift(raw: string): boolean {
  return /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(raw.replace(/\s+/g, '').toUpperCase());
}

export function validateCreditor(details: CreditorDetails): ValidationResult {
  const errors: string[] = [];
  let rail: ValidationResult['rail'] = 'unknown';
  let checked = false;

  if (details.iban) {
    rail = 'iban';
    checked = true;
    if (!isValidIban(details.iban)) errors.push('IBAN checksum failed (ISO 7064 MOD 97-10)');
  } else if (details.accountNumber || details.bankCode) {
    rail = 'local';
    if (details.bankCode && /^\d{9}$/.test(details.bankCode.replace(/\s+/g, ''))) {
      checked = true;
      if (!isValidAbaRoutingNumber(details.bankCode)) {
        errors.push('ABA routing number checksum failed');
      }
    }
  }

  if (details.swift) {
    checked = true;
    if (!isPlausibleSwift(details.swift)) {
      errors.push('SWIFT/BIC format looks invalid (expected 8 or 11 letters/digits)');
    }
  }

  const status: ValidationStatus = !checked ? 'NOT_CHECKED' : errors.length ? 'INVALID' : 'VALID';
  return { rail, status, errors };
}

// Shared by the FC's direct-approve path and the CFO Decision stage's
// release/approve actions — both end the same way: build the immutable
// snapshot and log it, regardless of which stage actually got the request
// to APPROVED.
export async function finalizeApprovedPayment(
  requestId: string,
  request: {
    amount: string;
    currency: string;
    vendorName: string | null;
    vendorIban: string | null;
    vendorAccountNumber: string | null;
    vendorSwift: string | null;
    vendorBankCode: string | null;
    vendorBankName: string | null;
    vendorBankAddress: string | null;
    purposeCode: string | null;
    mandateId: string | null;
    mandateState: MandateState | null;
    mandateVariancePct: number | null;
    invoiceDate: Date | null;
  },
  paymentMeans: { rail: string | null; label: string | null }
) {
  if (request.mandateId && (request.mandateState === 'MATCHED' || request.mandateState === 'DEVIATED')) {
    // §5: "A draw is claimed on entry to Approved" — same transaction
    // boundary as building the payment instruction, since both only
    // happen once a request is genuinely done.
    await claimMandateDraw({
      requestId,
      mandateId: request.mandateId,
      amount: request.amount,
      mandateState: request.mandateState,
      variancePct: request.mandateVariancePct,
      // The same date the match was made on (confirm/route.ts), so the
      // draw counts against the period the invoice belongs to — not the
      // month it happened to be approved in.
      refDate: request.invoiceDate ?? new Date(),
    });
  }

  const instruction = await buildPaymentInstruction(
    requestId,
    request.amount,
    request.currency,
    {
      vendorName: request.vendorName!,
      iban: request.vendorIban,
      accountNumber: request.vendorAccountNumber,
      swift: request.vendorSwift,
      bankCode: request.vendorBankCode,
      bankName: request.vendorBankName,
      bankAddress: request.vendorBankAddress,
    },
    paymentMeans,
    request.purposeCode
  );
  await appendEvent({
    requestId,
    eventType: 'payment_instruction_built',
    actor: 'system',
    comment: `${
      instruction.validationStatus === 'VALID'
        ? `Payment instruction built and validated for the ${instruction.rail} rail.`
        : instruction.validationStatus === 'INVALID'
          ? `Payment instruction built, but validation failed: ${(instruction.validationErrors as string[]).join('; ')}`
          : 'Payment instruction built; no rail-specific checksum applies to these details.'
    }${paymentMeans.label ? ` Payment means: ${paymentMeans.label}.` : ''}`,
  });
  return instruction;
}

export async function buildPaymentInstruction(
  requestId: string,
  amount: string,
  currency: string,
  creditor: CreditorDetails,
  paymentMeans: { rail: string | null; label: string | null },
  purposeCode: string | null
) {
  const { rail, status, errors } = validateCreditor(creditor);

  return prisma.paymentInstruction.create({
    data: {
      requestId,
      creditorName: creditor.vendorName,
      creditorIban: creditor.iban,
      creditorAccount: creditor.accountNumber,
      creditorSwift: creditor.swift,
      creditorBankCode: creditor.bankCode,
      creditorBankName: creditor.bankName,
      creditorBankAddress: creditor.bankAddress,
      amount,
      currency,
      rail,
      paymentMeansRail: paymentMeans.rail,
      paymentMeansLabel: paymentMeans.label,
      purposeCode,
      validationStatus: status,
      validationErrors: errors.length ? (errors as unknown as Prisma.InputJsonValue) : undefined,
    },
  });
}
