// Real login, on top of the named-string roles the rest of the app still
// uses (see the note on the User model in schema.prisma). One Super Admin,
// bootstrapped from SUPER_ADMIN_EMAIL, invites everyone else and assigns
// their one role; nobody else can create a User row (src/lib/users.ts).
// Logging in is email + password. Nobody is given a password: an invited
// user gets an emailed "set your password" link (valid 7 days) and accepts
// the invitation by choosing one; "Forgot password?" sends the same kind
// of link (valid 1 hour). Opening a link never uses it up — mail scanners
// open links in emails too — only submitting the new password does.
//
// The session is a signed cookie (HMAC-SHA256, SESSION_SECRET), not a
// database-backed session table — simplest thing that works for a demo.
// Disclosed trade-off: there is no server-side revocation list, so a
// stolen cookie stays valid until it expires (30 days) or the account is
// deactivated (checked on every request — a deactivated user's existing
// cookie stops working immediately).

import { randomBytes, createHash, createHmac, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import type { TokenPurpose, UserRole } from '@prisma/client';
import { prisma } from './db';
import { sendInvitationEmail, sendPasswordResetEmail } from './mailer';
import { hashPassword, verifyPassword } from './password';
import { ROLE_LABELS } from './userRoles';

export class AuthInputError extends Error {}

const SESSION_COOKIE_NAME = 'session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const LINK_TTL_MS: Record<TokenPurpose, number> = {
  INVITE: 7 * 24 * 60 * 60 * 1000, // 7 days — time to notice and open the invitation
  RESET: 60 * 60 * 1000, // 1 hour
};

function sessionSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is not set — required to sign/verify login sessions');
  return secret;
}

function sign(value: string): string {
  return createHmac('sha256', sessionSecret()).update(value).digest('hex');
}

function signSessionCookie(userId: string): string {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000 })).toString(
    'base64url'
  );
  return `${payload}.${sign(payload)}`;
}

function verifySessionCookie(cookieValue: string | undefined): { uid: string } | null {
  if (!cookieValue) return null;
  const [payload, signature] = cookieValue.split('.');
  if (!payload || !signature) return null;

  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof uid !== 'string' || typeof exp !== 'number' || exp < Date.now()) return null;
    return { uid };
  } catch {
    return null;
  }
}

export interface CurrentUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const store = await cookies();
  const session = verifySessionCookie(store.get(SESSION_COOKIE_NAME)?.value);
  if (!session) return null;

  const user = await prisma.user.findUnique({ where: { id: session.uid } });
  if (!user || !user.active) return null;

  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

// For Server Component pages — sends the browser to /login or / instead
// of rendering the page.
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}

export async function requireRole(role: UserRole | UserRole[]): Promise<CurrentUser> {
  const user = await requireUser();
  const allowed = Array.isArray(role) ? role.includes(user.role) : user.role === role;
  if (!allowed) redirect('/');
  return user;
}

// For Route Handlers — a JSON 401/403 instead of an HTML redirect, same
// shape as every other *InputError in this codebase (see cost-centres,
// mandates, routing-config, ...).
export class AuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function requireApiUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthError('Not signed in', 401);
  return user;
}

export async function requireApiRole(role: UserRole | UserRole[]): Promise<CurrentUser> {
  const user = await requireApiUser();
  const allowed = Array.isArray(role) ? role.includes(user.role) : user.role === role;
  if (!allowed) throw new AuthError('Not allowed', 403);
  return user;
}

// Sets the signed session cookie — call after a successful sign-in.
export async function createSession(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
  const store = await cookies();
  store.set(SESSION_COOKIE_NAME, signSessionCookie(userId), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function clearSession(): Promise<void> {
  const store = await cookies();
  store.delete(SESSION_COOKIE_NAME);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

// §-less (this is the auth slice, not from the design doc): the one
// bootstrap exception to "only the Super Admin creates users" — the very
// first Super Admin has nobody to invite them. SUPER_ADMIN_EMAIL requesting
// a link, with no Super Admin in the database yet, creates that account.
async function maybeBootstrapSuperAdmin(emailLower: string) {
  const bootstrapEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  if (!bootstrapEmail || emailLower !== bootstrapEmail) return null;

  const existingSuperAdmin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN' } });
  if (existingSuperAdmin) return null;

  return prisma.user.create({
    data: { email: emailLower, name: 'Super Admin', role: 'SUPER_ADMIN', active: true },
  });
}

// A fresh "set your password" link. Any earlier unused link for the same
// user stops working, so only the most recently sent email is valid.
export async function createPasswordLink(userId: string, purpose: TokenPurpose, origin: string): Promise<string> {
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  await prisma.$transaction([
    prisma.loginToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
    prisma.loginToken.create({
      data: { tokenHash, userId, purpose, expiresAt: new Date(Date.now() + LINK_TTL_MS[purpose]) },
    }),
  ]);
  return `${origin}/set-password?token=${rawToken}`;
}

type LinkUser = { id: string; email: string; name: string; role: UserRole; invitedBy: string | null; passwordHash: string | null };

// Someone who never set a password (never accepted the invitation) gets the
// invitation again; everyone else gets a password reset.
export function linkPurposeFor(user: LinkUser): TokenPurpose {
  return user.passwordHash ? 'RESET' : 'INVITE';
}

export async function emailPasswordLink(user: LinkUser, purpose: TokenPurpose, url: string): Promise<void> {
  if (purpose === 'INVITE') {
    await sendInvitationEmail(user.email, user.name, url, ROLE_LABELS[user.role], user.invitedBy);
  } else {
    await sendPasswordResetEmail(user.email, user.name, url);
  }
}

// "Forgot password?" on /login. Says plainly when an email was never
// invited — the original requirement for anyone not invited is a clear
// error, not silence.
export async function requestPasswordLink(emailRaw: string, origin: string): Promise<TokenPurpose> {
  const emailLower = normalizeEmail(emailRaw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
    throw new AuthInputError('Enter a valid email address');
  }

  let user = await prisma.user.findUnique({ where: { email: emailLower } });
  if (!user) user = await maybeBootstrapSuperAdmin(emailLower);

  if (!user) {
    throw new AuthInputError('This email hasn’t been invited to the Payment Request Portal.');
  }
  if (!user.active) {
    throw new AuthInputError('This account has been deactivated.');
  }

  const purpose = linkPurposeFor(user);
  await emailPasswordLink(user, purpose, await createPasswordLink(user.id, purpose, origin));
  return purpose;
}

export interface PasswordLink {
  tokenId: string;
  purpose: TokenPurpose;
  user: CurrentUser;
}

// Looks a link up without using it — what the /set-password page shows.
export async function findPasswordLink(rawToken: string): Promise<PasswordLink> {
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const token = await prisma.loginToken.findUnique({ where: { tokenHash }, include: { user: true } });

  if (!token || token.usedAt || token.expiresAt < new Date()) {
    throw new AuthInputError('This link has expired or has already been used.');
  }
  if (!token.user.active) {
    throw new AuthInputError('This account has been deactivated.');
  }
  const { user } = token;
  return { tokenId: token.id, purpose: token.purpose, user: { id: user.id, email: user.email, name: user.name, role: user.role } };
}

// Uses the link up and sets the password in one step — the only thing that
// consumes a link. The conditional update makes a double submit (or two
// tabs) fail cleanly instead of both succeeding.
export async function setPasswordWithLink(rawToken: string, newPassword: string): Promise<CurrentUser> {
  assertPasswordStrength(newPassword);
  const link = await findPasswordLink(rawToken);
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.loginToken.updateMany({ where: { id: link.tokenId, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) throw new AuthInputError('This link has expired or has already been used.');
    await tx.user.update({ where: { id: link.user.id }, data: { passwordHash: hashPassword(newPassword) } });
  });
  return link.user;
}

// TEST MODE (OPEN_REQUESTER_SIGNUP=true): anyone, with any email domain,
// can sign in as a Requester with just their email — no invitation, no
// password, no email round-trip — so the demo can be tried without a set
// of work accounts. Disclosed simplification: the email is NOT verified,
// so anyone can act as any Requester; it's safe only because a Requester
// can do nothing beyond raising and confirming their own requests.
// Accounts with any other role, or a Requester who chose a password,
// still need their password. Long-term this becomes "Sign in with Google"
// for the company domain (README → Pending).
export function openRequesterSignupEnabled(): boolean {
  return process.env.OPEN_REQUESTER_SIGNUP?.trim().toLowerCase() === 'true';
}

export async function requesterQuickSignIn(emailRaw: string, nameRaw: string): Promise<CurrentUser> {
  if (!openRequesterSignupEnabled()) throw new AuthInputError('Quick sign-in for requesters is turned off');
  const email = normalizeEmail(emailRaw);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new AuthInputError('Enter a valid email address');

  let user = await prisma.user.findUnique({ where: { email } });
  if (user) {
    if (!user.active) throw new AuthInputError('This account has been deactivated.');
    if (user.role !== 'REQUESTER' || user.passwordHash) {
      throw new AuthInputError('This account signs in with a password — use the form above.');
    }
  } else {
    const name = nameRaw.trim();
    if (!name) throw new AuthInputError('First time here? Enter your name too.');
    const sameName = await prisma.user.findFirst({ where: { name: { equals: name, mode: 'insensitive' } } });
    if (sameName) throw new AuthInputError(`Someone named "${sameName.name}" is already registered — add an initial or your department`);
    user = await prisma.user.create({ data: { email, name, role: 'REQUESTER', active: true } });
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

// One generic error for every failure reason (no account, wrong password,
// no password set, deactivated) — unlike requestPasswordLink's specific
// "not invited" message, a password attempt shouldn't tell a guesser which
// email addresses exist.
export async function loginWithPassword(emailRaw: string, password: string): Promise<CurrentUser> {
  const emailLower = normalizeEmail(emailRaw);
  let user = await prisma.user.findUnique({ where: { email: emailLower } });

  if (!user?.passwordHash) {
    const bootstrapped = await maybeBootstrapSuperAdminWithPassword(emailLower, password, user);
    if (bootstrapped) user = bootstrapped;
  }

  if (!user || !user.active || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    throw new AuthInputError('Invalid email or password');
  }

  return { id: user.id, email: user.email, name: user.name, role: user.role };
}

// Email-free way in for the first Super Admin: SUPER_ADMIN_EMAIL plus
// SUPER_ADMIN_PASSWORD (both env vars) sign in directly, so getting the
// portal running never depends on outbound email working. It only applies
// while that account has no password of its own — the env password
// becomes its first password, and once it's changed at /account the env
// value stops working.
async function maybeBootstrapSuperAdminWithPassword(
  emailLower: string,
  password: string,
  existing: Awaited<ReturnType<typeof prisma.user.findUnique>>
) {
  const bootstrapEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const bootstrapPassword = process.env.SUPER_ADMIN_PASSWORD;
  if (!bootstrapEmail || !bootstrapPassword || emailLower !== bootstrapEmail) return null;

  const given = createHash('sha256').update(password).digest();
  const expected = createHash('sha256').update(bootstrapPassword).digest();
  if (!timingSafeEqual(given, expected)) return null;

  const user = existing ?? (await maybeBootstrapSuperAdmin(emailLower));
  if (!user || user.role !== 'SUPER_ADMIN' || user.passwordHash) return null;

  return prisma.user.update({ where: { id: user.id }, data: { passwordHash: hashPassword(bootstrapPassword) } });
}

const MIN_PASSWORD_LENGTH = 8;

function assertPasswordStrength(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthInputError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
}

// /account: currentPassword is required once a password already exists.
export async function setPassword(userId: string, newPassword: string, currentPassword?: string): Promise<void> {
  assertPasswordStrength(newPassword);

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AuthInputError('User not found');

  if (user.passwordHash) {
    if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
      throw new AuthInputError('Current password is incorrect');
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { passwordHash: hashPassword(newPassword) } });
}
