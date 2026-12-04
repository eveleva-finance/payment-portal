// Phase 3 (demo slice): the budget-owner <-> cost-centre mapping (§5). A
// cost centre is added through the portal rather than seeded only in code,
// since Finance is meant to maintain this list, not a developer.

import type { CostCentre } from '@prisma/client';
import type { CurrentUser } from './auth';
import { prisma } from './db';
import { canManageCostCentres } from './permissions';

export function listCostCentres(): Promise<CostCentre[]> {
  return prisma.costCentre.findMany({ orderBy: { name: 'asc' } });
}

export class CostCentreInputError extends Error {}

// Common department names offered as suggestions (in "Add a department" and
// when inviting a Budget Owner) before they exist; any other name can be typed.
export const SUGGESTED_COST_CENTRES = ['HR', 'IT', 'Legal', 'Marketing', 'Finance', 'Admin', 'Recruiting', 'Education'];

const MANAGE_DENIED = 'Only the Financial Controller, the CFO, the CEO or a Super Admin may manage cost centres';

// The owner is picked from Budget Owner accounts only — which also keeps
// §6b's "a Vendor Administrator must not also be a budget owner" true by
// construction (one role per user).
async function findBudgetOwner(ownerUserId: string) {
  const owner = ownerUserId ? await prisma.user.findUnique({ where: { id: ownerUserId } }) : null;
  if (!owner || !owner.active || owner.role !== 'BUDGET_OWNER') {
    throw new CostCentreInputError('Select the budget owner — an active user with the Budget Owner role');
  }
  return owner;
}

// Hands a department to another budget owner. Requests already waiting at
// Owner Approval follow the department: the new owner approves them (the
// approver is always derived from the cost centre). The old owner's
// delegations for it stop applying. Simplification: owner changes aren't
// journalled — cost centres have no history table in this demo.
export async function setCostCentreOwner(user: CurrentUser, costCentreId: string, ownerUserId: string): Promise<CostCentre> {
  if (!canManageCostCentres(user)) throw new CostCentreInputError(MANAGE_DENIED);
  const owner = await findBudgetOwner(ownerUserId);
  const costCentre = await prisma.costCentre.findUnique({ where: { id: costCentreId } });
  if (!costCentre) throw new CostCentreInputError('Cost centre not found');
  return prisma.costCentre.update({ where: { id: costCentreId }, data: { ownerName: owner.name } });
}

// Takes a department's budget owner away without naming a new one. Its
// requests then skip owner approval and need the CFO (§5's "no budget owner
// mapped" path, decided at confirmation) until "Change owner" gives it one.
// Refused while requests wait at Owner Approval — nobody could act on them.
export async function removeCostCentreOwner(user: CurrentUser, costCentreId: string): Promise<CostCentre> {
  if (!canManageCostCentres(user)) throw new CostCentreInputError(MANAGE_DENIED);
  const costCentre = await prisma.costCentre.findUnique({ where: { id: costCentreId } });
  if (!costCentre) throw new CostCentreInputError('Cost centre not found');
  if (!costCentre.ownerName) throw new CostCentreInputError(`${costCentre.name} has no budget owner`);
  const waiting = await prisma.paymentRequest.count({ where: { costCentreId, status: 'OWNER_APPROVAL' } });
  if (waiting) {
    throw new CostCentreInputError(
      `${waiting} ${waiting === 1 ? 'request is' : 'requests are'} waiting for ${costCentre.ownerName}'s approval — give ${costCentre.name} to another budget owner with "Change owner" instead`
    );
  }
  return prisma.costCentre.update({ where: { id: costCentreId }, data: { ownerName: null } });
}

export async function createCostCentre(user: CurrentUser, name: string, ownerUserId: string): Promise<CostCentre> {
  if (!canManageCostCentres(user)) {
    throw new CostCentreInputError(MANAGE_DENIED);
  }
  const trimmedName = name.trim();
  if (!trimmedName) throw new CostCentreInputError('Enter a department/cost centre name');

  const owner = await findBudgetOwner(ownerUserId);

  const existing = await prisma.costCentre.findUnique({ where: { name: trimmedName } });
  if (existing) throw new CostCentreInputError(`A cost centre named "${trimmedName}" already exists`);

  return prisma.costCentre.create({ data: { name: trimmedName, ownerName: owner.name } });
}
