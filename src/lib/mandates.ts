// §3's payment_mandates / §5 "Mandate matching": creating and
// suspending/reactivating a mandate. See src/lib/mandateMatch.ts for the
// matching and draw-claiming logic this data feeds.
//
// Simplified from the full design: both the budget owner's and the CFO's
// signatures are required up front, at creation, rather than the design's
// two-step "exists in draft, becomes active once both land" workflow — this
// demo has nowhere a half-signed mandate would be shown anyway. There is
// also no supersession (re-approving a deviation replaces the mandate with
// a new row) — only suspend/reactivate.

import type { Mandate, MandatePeriodicity } from '@prisma/client';
import { prisma } from './db';
import { normalizeVendorKey } from './beneficiary';
import { CFO_NAME } from './roles';
import { getConfigValue } from './routingConfig';
import { findActiveOwnerDelegate, isCfoOrActiveDeputy } from './delegation';

const PERIODICITIES: MandatePeriodicity[] = ['MONTHLY', 'QUARTERLY', 'SEMIANNUAL', 'ANNUAL'];

export class MandateInputError extends Error {}

function monthsBetween(from: Date, to: Date): number {
  return (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth());
}

export interface CreateMandateInput {
  name: string;
  vendorName: string;
  currency: string;
  amount: string;
  tolerancePct: string; // empty string = use the routing_config default
  periodicity: string;
  maxDrawsPerPeriod: string; // empty string = default 1
  costCentreId: string;
  validFrom: string; // yyyy-mm-dd
  validTo: string; // yyyy-mm-dd
  ownerApprovedBy: string;
  cfoApprovedBy: string;
  approvalEvidence: string;
}

export async function createMandate(input: CreateMandateInput): Promise<Mandate> {
  const name = input.name.trim();
  if (!name) throw new MandateInputError('Enter a name for this mandate');

  const vendorName = input.vendorName.trim();
  if (!vendorName) throw new MandateInputError("Enter the vendor's name");
  const vendorKey = normalizeVendorKey(vendorName);
  const beneficiary = await prisma.beneficiary.findFirst({ where: { vendorKey, active: true } });
  if (!beneficiary) {
    throw new MandateInputError(
      `No beneficiary record found for "${vendorName}" — a mandate needs a vendor who already has at least one invoice on file`
    );
  }

  const currency = input.currency.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new MandateInputError('Currency must be a 3-letter ISO code, e.g. USD');

  const amount = Number.parseFloat(input.amount);
  if (!input.amount || Number.isNaN(amount) || amount <= 0) {
    throw new MandateInputError('Amount must be a positive number');
  }

  const tolerancePct = input.tolerancePct.trim()
    ? Number.parseFloat(input.tolerancePct)
    : await getConfigValue<number>('mandate_default_tolerance_pct');
  if (Number.isNaN(tolerancePct) || tolerancePct < 0) {
    throw new MandateInputError('Tolerance must be a non-negative percentage');
  }

  const periodicity = input.periodicity.trim().toUpperCase() as MandatePeriodicity;
  if (!PERIODICITIES.includes(periodicity)) {
    throw new MandateInputError(`Periodicity must be one of: ${PERIODICITIES.join(', ')}`);
  }

  const maxDrawsPerPeriod = input.maxDrawsPerPeriod.trim() ? Number.parseInt(input.maxDrawsPerPeriod, 10) : 1;
  if (!Number.isInteger(maxDrawsPerPeriod) || maxDrawsPerPeriod < 1) {
    throw new MandateInputError('Max draws per period must be a whole number of at least 1');
  }

  const costCentreId = input.costCentreId.trim();
  const costCentre = costCentreId ? await prisma.costCentre.findUnique({ where: { id: costCentreId } }) : null;
  if (!costCentre || !costCentre.active) {
    throw new MandateInputError('Select a valid, active cost centre');
  }

  const validFrom = input.validFrom ? new Date(input.validFrom) : null;
  const validTo = input.validTo ? new Date(input.validTo) : null;
  if (!validFrom || Number.isNaN(validFrom.getTime())) throw new MandateInputError('Enter a valid "valid from" date');
  if (!validTo || Number.isNaN(validTo.getTime())) {
    throw new MandateInputError('Enter a valid "valid to" date — a mandate must have an end date (§3)');
  }
  if (validFrom > validTo) throw new MandateInputError('"Valid from" must be on or before "valid to"');

  const maxDurationMonths = await getConfigValue<number>('mandate_max_duration_months');
  if (monthsBetween(validFrom, validTo) > maxDurationMonths) {
    throw new MandateInputError(
      `This mandate would run longer than ${maxDurationMonths} months (mandate_max_duration_months) — shorten it or raise the threshold at /routing-config`
    );
  }

  const ownerApprovedBy = input.ownerApprovedBy.trim();
  if (!ownerApprovedBy) throw new MandateInputError("Enter the budget owner's name");
  if (ownerApprovedBy.toLowerCase() !== costCentre.ownerName.toLowerCase()) {
    const delegation = await findActiveOwnerDelegate(costCentre, ownerApprovedBy);
    if (!delegation) {
      throw new MandateInputError(
        `Only ${costCentre.ownerName}, the budget owner for ${costCentre.name} (or an active delegate), may approve this mandate`
      );
    }
  }

  const cfoApprovedBy = input.cfoApprovedBy.trim();
  if (!cfoApprovedBy) throw new MandateInputError("Enter the CFO's name");
  if (!(await isCfoOrActiveDeputy(cfoApprovedBy))) {
    throw new MandateInputError(`Only ${CFO_NAME}, the CFO (or an activated deputy), may approve this mandate`);
  }

  const approvalEvidence = input.approvalEvidence.trim();
  if (!approvalEvidence) {
    throw new MandateInputError('Describe the contract or schedule this mandate rests on');
  }

  // §3: "At most one active mandate per (contractor_id, currency) with
  // overlapping validity." ACTIVE and SUSPENDED both count — a suspended
  // mandate still occupies its slot.
  const overlapping = await prisma.mandate.findFirst({
    where: {
      beneficiaryId: beneficiary.id,
      currency,
      status: { in: ['ACTIVE', 'SUSPENDED'] },
      validFrom: { lte: validTo },
      validTo: { gte: validFrom },
    },
  });
  if (overlapping) {
    throw new MandateInputError(
      `An existing mandate ("${overlapping.name}") already covers this vendor/currency for an overlapping period`
    );
  }

  const now = new Date();
  return prisma.mandate.create({
    data: {
      name,
      beneficiaryId: beneficiary.id,
      currency,
      amount: input.amount,
      tolerancePct,
      periodicity,
      maxDrawsPerPeriod,
      costCentreId: costCentre.id,
      validFrom,
      validTo,
      ownerApprovedBy,
      ownerApprovedAt: now,
      cfoApprovedBy,
      cfoApprovedAt: now,
      approvalEvidence,
    },
  });
}

// §5: "a CFO who suspends a mandate is asking to see those payments" —
// suspension (and reversing it) is the CFO's call alone, same as the CFO
// Decision stage itself.
export async function setMandateStatus(mandateId: string, actor: string, status: 'ACTIVE' | 'SUSPENDED'): Promise<Mandate> {
  const trimmed = actor.trim();
  if (!trimmed) throw new MandateInputError("Enter the CFO's name");
  if (!(await isCfoOrActiveDeputy(trimmed))) {
    throw new MandateInputError(`Only ${CFO_NAME}, the CFO (or an activated deputy), may change a mandate's status`);
  }

  const mandate = await prisma.mandate.findUnique({ where: { id: mandateId } });
  if (!mandate) throw new MandateInputError('Mandate not found');

  return prisma.mandate.update({ where: { id: mandateId }, data: { status } });
}
