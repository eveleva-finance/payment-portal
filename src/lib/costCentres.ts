// Phase 3 (demo slice): the budget-owner <-> cost-centre mapping (§5). A
// cost centre is added through the portal rather than seeded only in code,
// since Finance is meant to maintain this list, not a developer.

import type { CostCentre } from '@prisma/client';
import { prisma } from './db';
import { isVendorAdministrator } from './roles';

export function listCostCentres(): Promise<CostCentre[]> {
  return prisma.costCentre.findMany({ orderBy: { name: 'asc' } });
}

export class CostCentreInputError extends Error {}

export async function createCostCentre(name: string, ownerName: string): Promise<CostCentre> {
  const trimmedName = name.trim();
  const trimmedOwner = ownerName.trim();
  if (!trimmedName) throw new CostCentreInputError('Enter a department/cost centre name');
  if (!trimmedOwner) throw new CostCentreInputError('Enter the budget owner\'s name');

  // §6b segregation of duties, applied the other direction: a Vendor
  // Administrator must not also be a budget owner (see src/lib/roles.ts).
  if (isVendorAdministrator(trimmedOwner)) {
    throw new CostCentreInputError(
      `"${trimmedOwner}" is a Vendor Administrator — they cannot also be a budget owner (§6b segregation of duties)`
    );
  }

  const existing = await prisma.costCentre.findUnique({ where: { name: trimmedName } });
  if (existing) throw new CostCentreInputError(`A cost centre named "${trimmedName}" already exists`);

  return prisma.costCentre.create({ data: { name: trimmedName, ownerName: trimmedOwner } });
}
