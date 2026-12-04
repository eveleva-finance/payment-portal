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
  costCentreNameRaw = ''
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

  // A Budget Owner is invited for one cost centre: an existing one is
  // handed over from whoever owned it (same as "Change owner" on
  // /cost-centres); a new name creates it. More can be given at Cost Centres.
  const costCentreName = costCentreNameRaw.trim();
  if (role === 'BUDGET_OWNER' && !costCentreName) throw new UserInputError('Choose or type the cost centre they own');
  if (costCentreName && role !== 'BUDGET_OWNER') throw new UserInputError('Only a Budget Owner can own a cost centre');
  if (costCentreName.length > 80) throw new UserInputError('The cost centre name is too long (80 characters max)');
  const costCentre = costCentreName
    ? await prisma.costCentre.findFirst({ where: { name: { equals: costCentreName, mode: 'insensitive' } } })
    : null;
  if (costCentre && !costCentre.active) {
    throw new UserInputError(`The cost centre "${costCentre.name}" is deactivated`);
  }

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: { email, name, role: role as UserRole, active: true, invitedBy: invitedByName },
    });
    if (costCentre) await tx.costCentre.update({ where: { id: costCentre.id }, data: { ownerName: name } });
    else if (costCentreName) await tx.costCentre.create({ data: { name: costCentreName, ownerName: name } });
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

export async function setUserActive(actor: { id: string }, id: string, active: boolean): Promise<User> {
  if (id === actor.id) throw new UserInputError('You can’t deactivate yourself');
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');
  return prisma.user.update({ where: { id }, data: { active } });
}

// Active departments this person owns (cost centres are linked by name).
function departmentsOwnedBy(name: string) {
  return prisma.costCentre.findMany({ where: { ownerName: { equals: name, mode: 'insensitive' }, active: true } });
}

async function assertOwnsNoDepartments(user: User, action: string) {
  const owned = await departmentsOwnedBy(user.name);
  if (owned.length) {
    throw new UserInputError(
      `${user.name} owns ${owned.map((cc) => cc.name).join(', ')} — give ${owned.length > 1 ? 'them' : 'it'} to another Budget Owner at Cost Centres before you ${action}`
    );
  }
}

// Change someone's one role. For a Budget Owner, costCentreIds are the
// departments to hand them (ticked = becomes theirs; it never takes a
// department away — that's "Change owner" on /cost-centres). Moving a
// Budget Owner to another role is refused while they still own one, so a
// department never silently loses its approver.
export async function changeUserRole(actor: { id: string }, id: string, roleRaw: string, costCentreIds: string[]): Promise<User> {
  if (id === actor.id) throw new UserInputError('You can’t change your own role — ask another Super Admin');
  if (!USER_ROLES.includes(roleRaw as UserRole)) throw new UserInputError('Select a valid role');
  const role = roleRaw as UserRole;

  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');

  const ids = [...new Set(costCentreIds)];
  if (ids.length && role !== 'BUDGET_OWNER') throw new UserInputError('Only a Budget Owner can own departments');
  if (user.role === 'BUDGET_OWNER' && role !== 'BUDGET_OWNER') await assertOwnsNoDepartments(user, 'change their role');
  const departments = ids.length ? await prisma.costCentre.findMany({ where: { id: { in: ids }, active: true } }) : [];
  if (departments.length !== ids.length) throw new UserInputError('Select valid, active departments');

  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.update({ where: { id }, data: { role } });
    if (ids.length) await tx.costCentre.updateMany({ where: { id: { in: ids } }, data: { ownerName: user.name } });
    return updated;
  });
}

// Withdraw an invitation nobody accepted yet: the account is removed
// entirely (its links stop working). Someone who has signed in is
// deactivated instead, never deleted — their name is on requests and in
// the journal.
export async function cancelInvitation(actor: { id: string }, id: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');
  if (id === actor.id || user.passwordHash || user.lastLoginAt) {
    throw new UserInputError('Only an invitation that hasn’t been accepted yet can be cancelled — deactivate this user instead');
  }
  await assertOwnsNoDepartments(user, 'cancel the invitation');
  await prisma.$transaction([prisma.loginToken.deleteMany({ where: { userId: id } }), prisma.user.delete({ where: { id } })]);
}
