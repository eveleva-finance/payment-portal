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

export async function createCostCentre(user: CurrentUser, name: string, ownerUserId: string): Promise<CostCentre> {
  if (!canManageCostCentres(user)) {
    throw new CostCentreInputError('Only the Financial Controller, the CFO or the CEO may add a cost centre');
  }
  const trimmedName = name.trim();
  if (!trimmedName) throw new CostCentreInputError('Enter a department/cost centre name');

  // The owner is picked from Budget Owner accounts only — which also keeps
  // §6b's "a Vendor Administrator must not also be a budget owner" true by
  // construction (one role per user).
  const owner = ownerUserId ? await prisma.user.findUnique({ where: { id: ownerUserId } }) : null;
  if (!owner || !owner.active || owner.role !== 'BUDGET_OWNER') {
    throw new CostCentreInputError('Select the budget owner — an active user with the Budget Owner role');
  }

  const existing = await prisma.costCentre.findUnique({ where: { name: trimmedName } });
  if (existing) throw new CostCentreInputError(`A cost centre named "${trimmedName}" already exists`);

  return prisma.costCentre.create({ data: { name: trimmedName, ownerName: owner.name } });
}
