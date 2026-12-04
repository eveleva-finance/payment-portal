// §3 `delegations` / §7 "Delegation" and "The Deputy CFO sees the same
// console": two distinct standing-in mechanisms —
//  - a budget owner delegating their cost centre(s) to another user for a
//    date range (self-service: the signed-in owner sets up their own);
//  - the CEO/CFO activating the Deputy CFO, either standing (always) or
//    for a dated absence window. Any user with the Deputy CFO role may act
//    while an activation is open — this demo has no per-deputy activation.
// Neither changes who shows up as the acting party on a request — the
// delegate's/deputy's own name is recorded as the event's actor.

import type { CostCentre } from '@prisma/client';
import type { CurrentUser } from './auth';
import { prisma } from './db';

export class DelegationInputError extends Error {}

export interface CreateOwnerDelegationInput {
  toUserId: string;
  costCentreId: string; // empty string = every cost centre the owner owns
  startsOn: string;
  endsOn: string;
}

export async function createOwnerDelegation(owner: CurrentUser, input: CreateOwnerDelegationInput) {
  if (owner.role !== 'BUDGET_OWNER') {
    throw new DelegationInputError('Only a Budget Owner may delegate their cost centres');
  }
  const fromOwnerName = owner.name;

  const delegate = input.toUserId ? await prisma.user.findUnique({ where: { id: input.toUserId } }) : null;
  if (!delegate || !delegate.active) throw new DelegationInputError('Select an active user to delegate to');
  if (delegate.id === owner.id) throw new DelegationInputError('Select a delegate other than yourself');

  const costCentreId = input.costCentreId.trim() || null;
  let costCentre: CostCentre | null = null;
  if (costCentreId) {
    costCentre = await prisma.costCentre.findUnique({ where: { id: costCentreId } });
    if (!costCentre || !costCentre.active) throw new DelegationInputError('Select a valid, active cost centre');
    if (costCentre.ownerName?.toLowerCase() !== fromOwnerName.toLowerCase()) {
      throw new DelegationInputError(`You do not own ${costCentre.name}`);
    }
  } else {
    const owned = await prisma.costCentre.findFirst({
      where: { ownerName: { equals: fromOwnerName, mode: 'insensitive' }, active: true },
    });
    if (!owned) throw new DelegationInputError('You are not the owner of any active cost centre');
  }

  const startsOn = input.startsOn ? new Date(input.startsOn) : null;
  const endsOn = input.endsOn ? new Date(input.endsOn) : null;
  if (!startsOn || Number.isNaN(startsOn.getTime())) throw new DelegationInputError('Enter a valid start date');
  if (!endsOn || Number.isNaN(endsOn.getTime())) throw new DelegationInputError('Enter a valid end date');
  if (startsOn > endsOn) throw new DelegationInputError('Start date must be on or before the end date');

  return prisma.ownerDelegation.create({
    data: { fromOwnerName, toName: delegate.name, costCentreId, startsOn, endsOn, createdBy: owner.name },
  });
}

export function listOwnerDelegations() {
  return prisma.ownerDelegation.findMany({ include: { costCentre: true }, orderBy: { createdAt: 'desc' } });
}

// Returns the matching active delegation, or null — used by owner-review
// to decide whether a non-owner actor may still act on this cost centre.
export async function findActiveOwnerDelegate(
  costCentre: { id: string; ownerName: string | null },
  actorName: string,
  today: Date = new Date()
) {
  if (!costCentre.ownerName) return null; // no owner, so nobody delegated it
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
  reason: string;
}

function assertCeoOrCfo(user: CurrentUser, action: string) {
  if (user.role !== 'CEO' && user.role !== 'CFO') {
    throw new DelegationInputError(`Only the CEO or the CFO may ${action} the deputy`);
  }
}

// §7: "a dated window the CFO or CEO opens."
export async function createCfoDeputyActivation(user: CurrentUser, input: CreateCfoDeputyActivationInput) {
  assertCeoOrCfo(user, 'activate');
  const activatedBy = user.name;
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

export async function revokeCfoDeputyActivation(id: string, user: CurrentUser) {
  assertCeoOrCfo(user, 'revoke');
  const activation = await prisma.cfoDeputyActivation.findUnique({ where: { id } });
  if (!activation) throw new DelegationInputError('Activation not found');
  return prisma.cfoDeputyActivation.update({ where: { id }, data: { revokedAt: new Date() } });
}

export function listCfoDeputyActivations() {
  return prisma.cfoDeputyActivation.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function isCfoDeputyActive(today: Date = new Date()): Promise<boolean> {
  const active = await prisma.cfoDeputyActivation.findFirst({
    where: {
      revokedAt: null,
      OR: [{ mode: 'STANDING' }, { mode: 'ABSENCE', startsOn: { lte: today }, endsOn: { gte: today } }],
    },
  });
  return !!active;
}
