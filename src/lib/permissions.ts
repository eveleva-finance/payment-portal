// Who may do what, decided from the signed-in user (src/lib/auth.ts) and
// their one role — the single place every Route Handler and page asks.
// People are matched by name against the rest of the schema
// (requesterName, CostCentre.ownerName, delegations); user names are
// unique, see the User model's note in schema.prisma.

import type { CostCentre, Prisma } from '@prisma/client';
import type { CurrentUser } from './auth';
import { prisma } from './db';
import { findActiveOwnerDelegate, isCfoDeputyActive } from './delegation';

export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

// Anyone signed in may raise a request (§2: every employee is a potential
// requester); only the person who raised it may confirm or correct it.
export function isRequesterOf(user: CurrentUser, request: { requesterName: string }): boolean {
  return sameName(user.name, request.requesterName);
}

// The active Budget Owner account behind a cost centre's ownerName, or
// null — §5's "no budget owner mapped" case.
export async function findCostCentreOwner(costCentre: Pick<CostCentre, 'ownerName'>) {
  if (!costCentre.ownerName) return null;
  return prisma.user.findFirst({
    where: { role: 'BUDGET_OWNER', active: true, name: { equals: costCentre.ownerName, mode: 'insensitive' } },
  });
}

// §5 stage 1 / §7 "Delegation": the cost centre's own budget owner, or
// whoever they've delegated it to for today.
export async function ownerApprovalRight(
  user: CurrentUser,
  costCentre: Pick<CostCentre, 'id' | 'ownerName'>
): Promise<{ allowed: boolean; asDelegate: boolean }> {
  if (user.role === 'BUDGET_OWNER' && sameName(user.name, costCentre.ownerName)) {
    return { allowed: true, asDelegate: false };
  }
  const delegation = await findActiveOwnerDelegate(costCentre, user.name);
  return { allowed: !!delegation, asDelegate: !!delegation };
}

export function isFinancialController(user: CurrentUser): boolean {
  return user.role === 'FINANCIAL_CONTROLLER';
}

// §6b: a Vendor Administrator, independent of the request's requester.
export function canVerifyBeneficiary(user: CurrentUser, request: { requesterName: string }): boolean {
  return user.role === 'VENDOR_ADMINISTRATOR' && !isRequesterOf(user, request);
}

// §7 "The Deputy CFO sees the same console": a Deputy CFO acts exactly
// like the CFO, but only while the CEO/CFO has an activation open.
export async function canActAsCfo(user: CurrentUser): Promise<boolean> {
  if (user.role === 'CFO') return true;
  return user.role === 'DEPUTY_CFO' && (await isCfoDeputyActive());
}

// §3: routing_config is "editable by the CEO and the CFO and by nobody else".
export function isCeoOrCfo(user: CurrentUser): boolean {
  return user.role === 'CEO' || user.role === 'CFO';
}

// The payment step after approval: only a Payment Officer marks a request
// as paid. (Not in the design doc — added for this demo; see PaymentStatus
// in schema.prisma.)
export function canMarkPaid(user: CurrentUser): boolean {
  return user.role === 'PAYMENT_OFFICER';
}

// The cost-centre list (and the bank export templates) are the Super
// Admin's alone — not the design doc's "Finance maintains", narrowed on
// request; the Super Admin also gives budget owners their department when
// inviting them.
export function canManageCostCentres(user: CurrentUser): boolean {
  return user.role === 'SUPER_ADMIN';
}

// Payer entities (not specified by the design doc): the Super Admin, the
// FC and the Payment Officer see the page and maintain the list.
export const PAYER_ENTITY_VIEW_ROLES = ['SUPER_ADMIN', 'FINANCIAL_CONTROLLER', 'PAYMENT_OFFICER'] as const;
export function canViewPayerEntities(user: CurrentUser): boolean {
  return (PAYER_ENTITY_VIEW_ROLES as readonly string[]).includes(user.role);
}
export function canManagePayerEntities(user: CurrentUser): boolean {
  return canViewPayerEntities(user);
}

// Thresholds (routing_config): §3 says "editable by the CEO and the CFO and
// by nobody else" — widened on request to the Super Admin as well, and
// hidden from every other role.
export const ROUTING_CONFIG_ROLES = ['CEO', 'CFO', 'SUPER_ADMIN'] as const;
export function canManageRoutingConfig(user: CurrentUser): boolean {
  return (ROUTING_CONFIG_ROLES as readonly string[]).includes(user.role);
}

// Reports (§10) are for finance leadership: the FC, CFO / Deputy CFO and
// CEO — plus the Super Admin, who runs the portal. Simplified from the
// design doc's per-report audience list to one rule for both reports.
export function canViewReports(user: CurrentUser): boolean {
  return ['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN'].includes(user.role);
}

// Which requests a user may see. Requesters and budget owners see the ones
// they raised, plus — as a cost centre's owner or its active delegate — that
// cost centre's requests (the ones they approve); nobody else's. Every other
// role (FC, CFO/Deputy, CEO, Vendor Administrator, Payment Officer, Super
// Admin) works across all requests and sees them all: `null` means no limit.
export async function visibleRequestsWhere(user: CurrentUser): Promise<Prisma.PaymentRequestWhereInput | null> {
  if (user.role !== 'REQUESTER' && user.role !== 'BUDGET_OWNER') return null;
  const costCentres = await prisma.costCentre.findMany({ select: { id: true, ownerName: true } });
  const approves: string[] = [];
  for (const cc of costCentres) {
    if ((await ownerApprovalRight(user, cc)).allowed) approves.push(cc.id);
  }
  return {
    OR: [
      { requesterName: { equals: user.name, mode: 'insensitive' } },
      ...(approves.length ? [{ costCentreId: { in: approves } }] : []),
    ],
  };
}

export async function canViewRequest(
  user: CurrentUser,
  request: { requesterName: string; costCentreId: string | null; costCentre?: Pick<CostCentre, 'id' | 'ownerName'> | null }
): Promise<boolean> {
  if (user.role !== 'REQUESTER' && user.role !== 'BUDGET_OWNER') return true;
  if (isRequesterOf(user, request)) return true;
  const costCentre =
    request.costCentre ??
    (request.costCentreId ? await prisma.costCentre.findUnique({ where: { id: request.costCentreId } }) : null);
  return !!costCentre && (await ownerApprovalRight(user, costCentre)).allowed;
}
