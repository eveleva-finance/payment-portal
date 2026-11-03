// User registry management — invite, list, activate/deactivate. Only ever
// called from Super-Admin-gated Route Handlers (requireRole('SUPER_ADMIN')
// in src/app/api/users/**); this file itself doesn't check who's calling.

import type { TokenPurpose, User, UserRole } from '@prisma/client';
import { prisma } from './db';
import { createPasswordLink, emailPasswordLink, linkPurposeFor } from './auth';
import { MailerError } from './mailer';
import { USER_ROLES } from './userRoles';

// The link is always handed back to the Super Admin as well, so onboarding
// never hinges on outbound email: if the email fails, they copy the link
// and send it themselves.
export interface LoginLinkResult {
  loginUrl: string;
  purpose: TokenPurpose;
  emailed: boolean;
  emailError: string | null;
}

async function issueLink(user: User, origin: string): Promise<LoginLinkResult> {
  const purpose = linkPurposeFor(user);
  const loginUrl = await createPasswordLink(user.id, purpose, origin);
  try {
    await emailPasswordLink(user, purpose, loginUrl);
    return { loginUrl, purpose, emailed: true, emailError: null };
  } catch (err) {
    if (err instanceof MailerError) return { loginUrl, purpose, emailed: false, emailError: err.message };
    throw err;
  }
}

export class UserInputError extends Error {}

export function listUsers(): Promise<User[]> {
  return prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function inviteUser(
  emailRaw: string,
  nameRaw: string,
  role: string,
  invitedByName: string,
  origin: string,
  costCentreIds: string[] = []
): Promise<{ user: User } & LoginLinkResult> {
  const email = emailRaw.trim().toLowerCase();
  const name = nameRaw.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserInputError('Enter a valid email address');
  if (!name) throw new UserInputError("Enter the person's name");
  if (!USER_ROLES.includes(role as UserRole)) throw new UserInputError('Select a valid role');

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new UserInputError(`"${email}" has already been invited`);
  // Names identify people across the rest of the schema (cost centre
  // owners, delegations, requesters — see the User model's note), so two
  // accounts may never share one.
  const sameName = await prisma.user.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
  if (sameName) throw new UserInputError(`A user named "${sameName.name}" already exists — use a distinguishable name`);

  // A Budget Owner can be handed their departments right away; this
  // replaces whoever owned them before (same as "Change owner" on
  // /cost-centres).
  const ids = [...new Set(costCentreIds)];
  if (ids.length && role !== 'BUDGET_OWNER') throw new UserInputError('Only a Budget Owner can own departments');
  const departments = ids.length ? await prisma.costCentre.findMany({ where: { id: { in: ids }, active: true } }) : [];
  if (departments.length !== ids.length) throw new UserInputError('Select valid, active departments');

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { email, name, role: role as UserRole, active: true, invitedBy: invitedByName },
    });
    if (ids.length) await tx.costCentre.updateMany({ where: { id: { in: ids } }, data: { ownerName: name } });
    return created;
  });

  return { user, ...(await issueLink(user, origin)) };
}

export async function newLoginLinkFor(id: string, origin: string): Promise<LoginLinkResult> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');
  if (!user.active) throw new UserInputError('Reactivate this user before sending them a link');
  return issueLink(user, origin);
}

export async function setUserActive(id: string, active: boolean): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');
  return prisma.user.update({ where: { id }, data: { active } });
}
