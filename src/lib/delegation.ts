// §3 `delegations` / §7 "Delegation" and "The Deputy CFO sees the same
// console": two distinct standing-in mechanisms —
//  - a budget owner delegating their cost centre(s) to someone else for a
//    date range (self-service: only the owner can set up their own
//    delegation);
//  - the CEO/CFO activating the one named Deputy CFO, either standing
//    (always) or for a dated absence window.
// Neither changes who shows up as the acting party on a request — the
// delegate's/deputy's own name is still recorded as the event's actor,
// same as every other role in this demo; these functions only decide
// whether that name is allowed to act.

import type { CostCentre } from '@prisma/client';
import { prisma } from './db';
import { isCfo, DEPUTY_CFO_NAME, isRoutingConfigEditor } from './roles';

export class DelegationInputError extends Error {}

export interface CreateOwnerDelegationInput {
  fromOwnerName: string;
  toName: string;
  costCentreId: string; // empty string = every cost centre fromOwnerName owns
  startsOn: string;
  endsOn: string;
  createdBy: string;
}

export async function createOwnerDelegation(input: CreateOwnerDelegationInput) {
  const fromOwnerName = input.fromOwnerName.trim();
  if (!fromOwnerName) throw new DelegationInputError("Enter the budget owner's name");
  const toName = input.toName.trim();
  if (!toName) throw new DelegationInputError("Enter the delegate's name");

  const createdBy = input.createdBy.trim();
  if (createdBy.toLowerCase() !== fromOwnerName.toLowerCase()) {
    throw new DelegationInputError('Only the budget owner themselves may set up their own delegation');
  }
  if (toName.toLowerCase() === fromOwnerName.toLowerCase()) {
    throw new DelegationInputError('Select a delegate other than yourself');
  }

  const costCentreId = input.costCentreId.trim() || null;
  let costCentre: CostCentre | null = null;
  if (costCentreId) {
    costCentre = await prisma.costCentre.findUnique({ where: { id: costCentreId } });
    if (!costCentre || !costCentre.active) throw new DelegationInputError('Select a valid, active cost centre');
    if (costCentre.ownerName.toLowerCase() !== fromOwnerName.toLowerCase()) {
      throw new DelegationInputError(`${fromOwnerName} does not own ${costCentre.name}`);
    }
  } else {
    const owned = await prisma.costCentre.findFirst({ where: { ownerName: fromOwnerName, active: true } });
    if (!owned) throw new DelegationInputError(`"${fromOwnerName}" is not the owner of any active cost centre`);
  }

  const startsOn = input.startsOn ? new Date(input.startsOn) : null;
  const endsOn = input.endsOn ? new Date(input.endsOn) : null;
  if (!startsOn || Number.isNaN(startsOn.getTime())) throw new DelegationInputError('Enter a valid start date');
  if (!endsOn || Number.isNaN(endsOn.getTime())) throw new DelegationInputError('Enter a valid end date');
  if (startsOn > endsOn) throw new DelegationInputError('Start date must be on or before the end date');

  return prisma.ownerDelegation.create({
    data: { fromOwnerName, toName, costCentreId, startsOn, endsOn, createdBy },
  });
}

export function listOwnerDelegations() {
  return prisma.ownerDelegation.findMany({ include: { costCentre: true }, orderBy: { createdAt: 'desc' } });
}

// Returns the matching active delegation, or null — used by owner-review
// to decide whether a non-owner actor may still act on this cost centre.
export async function findActiveOwnerDelegate(
  costCentre: { id: string; ownerName: string },
  actorName: string,
  today: Date = new Date()
) {
  return prisma.ownerDelegation.findFirst({
    where: {
      toName: { equals: actorName.trim(), mode: 'insensitive' },
      fromOwnerName: { equals: costCentre.ownerName, mode: 'insensitive' },
      OR: [{ costCentreId: null }, { costCentreId: costCentre.id }],
      startsOn: { lte: today },
      endsOn: { gte: today },
    },
  });
}

export interface CreateCfoDeputyActivationInput {
  mode: 'STANDING' | 'ABSENCE';
  startsOn: string; // required for ABSENCE
  endsOn: string; // required for ABSENCE
  activatedBy: string;
  reason: string;
}

// §7: "a dated window the CFO or CEO opens."
export async function createCfoDeputyActivation(input: CreateCfoDeputyActivationInput) {
  const activatedBy = input.activatedBy.trim();
  if (!isRoutingConfigEditor(activatedBy)) {
    throw new DelegationInputError(`Only the CEO or the CFO may activate the deputy`);
  }
  const reason = input.reason.trim();
  if (!reason) throw new DelegationInputError('A reason is required to activate the deputy');

  if (input.mode !== 'STANDING' && input.mode !== 'ABSENCE') {
    throw new DelegationInputError('mode must be STANDING or ABSENCE');
  }

  if (input.mode === 'ABSENCE') {
    const startsOn = input.startsOn ? new Date(input.startsOn) : null;
    const endsOn = input.endsOn ? new Date(input.endsOn) : null;
    if (!startsOn || Number.isNaN(startsOn.getTime())) throw new DelegationInputError('Enter a valid start date');
    if (!endsOn || Number.isNaN(endsOn.getTime())) throw new DelegationInputError('Enter a valid end date');
    if (startsOn > endsOn) throw new DelegationInputError('Start date must be on or before the end date');
    return prisma.cfoDeputyActivation.create({
      data: { mode: 'ABSENCE', startsOn, endsOn, activatedBy, reason },
    });
  }

  return prisma.cfoDeputyActivation.create({
    data: { mode: 'STANDING', activatedBy, reason },
  });
}

export async function revokeCfoDeputyActivation(id: string, actor: string) {
  const trimmed = actor.trim();
  if (!isRoutingConfigEditor(trimmed)) {
    throw new DelegationInputError('Only the CEO or the CFO may revoke the deputy');
  }
  const activation = await prisma.cfoDeputyActivation.findUnique({ where: { id } });
  if (!activation) throw new DelegationInputError('Activation not found');
  return prisma.cfoDeputyActivation.update({ where: { id }, data: { revokedAt: new Date() } });
}

export function listCfoDeputyActivations() {
  return prisma.cfoDeputyActivation.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function isActiveCfoDeputy(actorName: string, today: Date = new Date()): Promise<boolean> {
  if (actorName.trim().toLowerCase() !== DEPUTY_CFO_NAME.toLowerCase()) return false;
  const active = await prisma.cfoDeputyActivation.findFirst({
    where: {
      revokedAt: null,
      OR: [{ mode: 'STANDING' }, { mode: 'ABSENCE', startsOn: { lte: today }, endsOn: { gte: today } }],
    },
  });
  return !!active;
}

// Used everywhere `isCfo` alone used to gate an action — the CFO's own
// authority and an activated deputy's are interchangeable, per §7.
export async function isCfoOrActiveDeputy(actorName: string): Promise<boolean> {
  return isCfo(actorName) || (await isActiveCfoDeputy(actorName));
}
