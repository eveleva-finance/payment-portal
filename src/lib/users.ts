// User registry management — invite, list, activate/deactivate. Only ever
// called from Super-Admin-gated Route Handlers (requireRole('SUPER_ADMIN')
// in src/app/api/users/**); this file itself doesn't check who's calling.

import type { User, UserRole } from '@prisma/client';
import { prisma } from './db';
import { issueAndSendLoginLink } from './auth';
import { USER_ROLES } from './userRoles';

export class UserInputError extends Error {}

export function listUsers(): Promise<User[]> {
  return prisma.user.findMany({ orderBy: { createdAt: 'desc' } });
}

export async function inviteUser(
  emailRaw: string,
  nameRaw: string,
  role: string,
  invitedByName: string,
  origin: string
): Promise<User> {
  const email = emailRaw.trim().toLowerCase();
  const name = nameRaw.trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new UserInputError('Enter a valid email address');
  if (!name) throw new UserInputError("Enter the person's name");
  if (!USER_ROLES.includes(role as UserRole)) throw new UserInputError('Select a valid role');

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) throw new UserInputError(`"${email}" has already been invited`);

  const user = await prisma.user.create({
    data: { email, name, role: role as UserRole, active: true, invitedBy: invitedByName },
  });

  await issueAndSendLoginLink(user, origin);
  return user;
}

export async function setUserActive(id: string, active: boolean): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new UserInputError('User not found');
  return prisma.user.update({ where: { id }, data: { active } });
}
