// §3's payment_mandates / §5 "Mandate matching": creating and
// suspending/reactivating a mandate. See src/lib/mandateMatch.ts for the
// matching and draw-claiming logic this data feeds.
//
// Two signatures, in order: the cost centre's budget owner (or their
// delegate) creates the mandate, which signs it as owner and leaves it
// PENDING_CFO; the CFO (or an active Deputy CFO) signs it off, making it
// ACTIVE. Simplified from the design: no supersession (re-approving a
// deviation replaces the mandate with a new row) — only suspend/reactivate.

import type { Mandate, MandatePeriodicity } from '@prisma/client';
import { prisma } from './db';
import { normalizeVendorKey } from './beneficiary';
import type { CurrentUser } from './auth';
import { getConfigValue } from './routingConfig';
import { ownerApprovalRight, canActAsCfo } from './permissions';
import { ownerOf } from './labels';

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
  approvalEvidence: string;
}

export async function createMandate(user: CurrentUser, input: CreateMandateInput): Promise<Mandate> {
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
    throw new MandateInputError('Enter a valid "valid to" date — a mandate must have an end date');
  }
  if (validFrom > validTo) throw new MandateInputError('"Valid from" must be on or before "valid to"');

  const maxDurationMonths = await getConfigValue<number>('mandate_max_duration_months');
  if (monthsBetween(validFrom, validTo) > maxDurationMonths) {
    throw new MandateInputError(
      `This mandate would run longer than ${maxDurationMonths} months (mandate_max_duration_months) — shorten it or raise the threshold at /routing-config`
    );
  }

  if (!(await ownerApprovalRight(user, costCentre)).allowed) {
    throw new MandateInputError(
      `Only the budget owner for ${costCentre.name} (${ownerOf(costCentre)}) or an active delegate may create this mandate`
    );
  }

  const approvalEvidence = input.approvalEvidence.trim();
  if (!approvalEvidence) {
    throw new MandateInputError('Describe the contract or schedule this mandate rests on');
  }

  // §3: "At most one active mandate per (contractor_id, currency) with
  // overlapping validity." PENDING_CFO, ACTIVE and SUSPENDED all count — a
  // suspended or not-yet-signed mandate still occupies its slot.
  const overlapping = await prisma.mandate.findFirst({
    where: {
      beneficiaryId: beneficiary.id,
      currency,
      status: { in: ['PENDING_CFO', 'ACTIVE', 'SUSPENDED'] },
      validFrom: { lte: validTo },
      validTo: { gte: validFrom },
    },
  });
  if (overlapping) {
    throw new MandateInputError(
      `An existing mandate ("${overlapping.name}") already covers this vendor/currency for an overlapping period`
    );
  }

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
      ownerApprovedBy: user.name,
      ownerApprovedAt: new Date(),
      approvalEvidence,
      status: 'PENDING_CFO',
    },
  });
}

// The second signature — the mandate only starts matching once it lands.
export async function signOffMandate(mandateId: string, user: CurrentUser): Promise<Mandate> {
  if (!(await canActAsCfo(user))) {
    throw new MandateInputError('Only the CFO (or an activated Deputy CFO) may sign off a mandate');
  }
  const mandate = await prisma.mandate.findUnique({ where: { id: mandateId } });
  if (!mandate) throw new MandateInputError('Mandate not found');
  if (mandate.status !== 'PENDING_CFO') throw new MandateInputError('This mandate is not waiting for a CFO sign-off');

  return prisma.mandate.update({
    where: { id: mandateId },
    data: { status: 'ACTIVE', cfoApprovedBy: user.name, cfoApprovedAt: new Date() },
  });
}

// §5: "a CFO who suspends a mandate is asking to see those payments" —
// suspension (and reversing it) is the CFO's call alone, same as the CFO
// Decision stage itself.
export async function setMandateStatus(mandateId: string, user: CurrentUser, status: 'ACTIVE' | 'SUSPENDED'): Promise<Mandate> {
  if (!(await canActAsCfo(user))) {
    throw new MandateInputError("Only the CFO (or an activated Deputy CFO) may change a mandate's status");
  }

  const mandate = await prisma.mandate.findUnique({ where: { id: mandateId } });
  if (!mandate) throw new MandateInputError('Mandate not found');
  if (mandate.status === 'PENDING_CFO') throw new MandateInputError('Sign off this mandate first');

  return prisma.mandate.update({ where: { id: mandateId }, data: { status } });
}
