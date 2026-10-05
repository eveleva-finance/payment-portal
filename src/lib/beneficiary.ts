// Phase 2 (demo slice): matches a request's vendor + bank details against
// the beneficiary registry (§3/§6a of the design doc). Bank details are
// never edited in place — a mismatch supersedes the old record with a new,
// unverified one, and the request is flagged so approval can be gated on
// verification (see statemachine.ts / the review route).
//
// Vendors are matched by a normalized name rather than a proper
// contractor_id, since this demo has no separate contractor/vendor master
// table — good enough to demonstrate the registry-and-verification idea
// without building out the rest of §6b's vendor administration model.

import type { Beneficiary, BeneficiaryStatus } from '@prisma/client';
import { prisma } from './db';

export interface BeneficiaryInput {
  vendorName: string;
  iban: string | null;
  accountNumber: string | null;
  swift: string | null;
  bankCode: string | null;
  bankName: string | null;
  bankAddress: string | null;
}

export interface MatchResult {
  beneficiary: Beneficiary;
  status: BeneficiaryStatus;
}

export function normalizeVendorKey(vendorName: string): string {
  return vendorName.trim().toLowerCase().replace(/\s+/g, ' ');
}

function norm(value: string | null): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed.toUpperCase() : null;
}

// Two records "conflict" when both name a value for the same field and
// those values differ. A field present on one side only (e.g. the vendor
// added a SWIFT code that wasn't on file before) is not by itself a
// mismatch — only a changed value on an already-known field is.
function bankDetailsConflict(a: BeneficiaryInput, b: Beneficiary): boolean {
  const pairs: Array<[string | null, string | null]> = [
    [norm(a.iban), norm(b.iban)],
    [norm(a.accountNumber), norm(b.accountNumber)],
    [norm(a.swift), norm(b.swift)],
    [norm(a.bankCode), norm(b.bankCode)],
  ];
  return pairs.some(([x, y]) => x !== null && y !== null && x !== y);
}

export async function matchBeneficiary(input: BeneficiaryInput): Promise<MatchResult> {
  const vendorKey = normalizeVendorKey(input.vendorName);

  const current = await prisma.beneficiary.findFirst({
    where: { vendorKey, active: true },
    orderBy: { createdAt: 'desc' },
  });

  if (!current) {
    const created = await prisma.beneficiary.create({
      data: {
        vendorKey,
        vendorName: input.vendorName,
        iban: input.iban,
        accountNumber: input.accountNumber,
        swift: input.swift,
        bankCode: input.bankCode,
        bankName: input.bankName,
        bankAddress: input.bankAddress,
        active: true,
        verified: false,
      },
    });
    return { beneficiary: created, status: 'NEW' };
  }

  if (!bankDetailsConflict(input, current)) {
    return { beneficiary: current, status: 'MATCHED' };
  }

  // Bank details changed since the last known record for this vendor —
  // supersede it with a new, unverified one rather than editing in place.
  const [, superseding] = await prisma.$transaction([
    prisma.beneficiary.update({ where: { id: current.id }, data: { active: false } }),
    prisma.beneficiary.create({
      data: {
        vendorKey,
        vendorName: input.vendorName,
        iban: input.iban,
        accountNumber: input.accountNumber,
        swift: input.swift,
        bankCode: input.bankCode,
        bankName: input.bankName,
        bankAddress: input.bankAddress,
        active: true,
        verified: false,
        supersedesId: current.id,
      },
    }),
  ]);

  return { beneficiary: superseding, status: 'MISMATCH' };
}

export async function verifyBeneficiary(beneficiaryId: string, verifiedBy: string): Promise<Beneficiary> {
  return prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { verified: true, verifiedBy, verifiedAt: new Date() },
  });
}

// §6a: the second, independent confirmation required above
// `vendor_two_verifier_threshold_usd` — a different Vendor Administrator
// than the one who did the first verification.
export async function secondVerifyBeneficiary(beneficiaryId: string, verifiedBy: string): Promise<Beneficiary> {
  return prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { secondVerifiedBy: verifiedBy, secondVerifiedAt: new Date() },
  });
}
