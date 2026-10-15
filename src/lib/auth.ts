// Real login, on top of the named-string roles the rest of the app still
// uses (see the note on the User model in schema.prisma). One Super Admin,
// bootstrapped from SUPER_ADMIN_EMAIL, invites everyone else and assigns
// their one role; nobody else can create a User row (src/lib/users.ts).
// Logging in is a one-time emailed link (src/lib/mailer.ts) by default —
// nothing to hash, leak or reset — with an optional password as a second
// way in: nobody has one until they set it themselves at /account
// (src/app/account), so the link is always there as a fallback even for
// someone who forgets their password.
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
import type { UserRole } from '@prisma/client';
import { prisma } from './db';
import { sendLoginLinkEmail } from './mailer';
import { hashPassword, verifyPassword } from './password';

export class AuthInputError extends Error {}

const SESSION_COOKIE_NAME = 'session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days
const LOGIN_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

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

// Sets the signed session cookie — call after a login link is verified.
export async function createSession(userId: string): Promise<void> {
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

export async function createLoginLink(userId: string, origin: string): Promise<string> {
  const rawToken = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  await prisma.loginToken.create({
    data: { tokenHash, userId, expiresAt: new Date(Date.now() + LOGIN_TOKEN_TTL_MS) },
  });
  return `${origin}/api/auth/verify?token=${rawToken}`;
}

export async function issueAndSendLoginLink(user: { id: string; email: string; name: string }, origin: string): Promise<void> {
  const loginUrl = await createLoginLink(user.id, origin);
  await sendLoginLinkEmail(user.email, user.name, loginUrl);
}

export async function requestLoginLink(emailRaw: string, origin: string): Promise<void> {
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

  await issueAndSendLoginLink(user, origin);
}

export async function verifyLoginToken(rawToken: string): Promise<CurrentUser> {
  const tokenHash = createHash('sha256').update(rawToken).digest('hex');
  const token = await prisma.loginToken.findUnique({ where: { tokenHash }, include: { user: true } });

  if (!token || token.usedAt || token.expiresAt < new Date()) {
    throw new AuthInputError('This login link is invalid or has expired.');
  }
  if (!token.user.active) {
    throw new AuthInputError('This account has been deactivated.');
  }

  await prisma.loginToken.update({ where: { id: token.id }, data: { usedAt: new Date() } });

  return { id: token.user.id, email: token.user.email, name: token.user.name, role: token.user.role };
}

// One generic error for every failure reason (no account, wrong password,
// no password set, deactivated) — unlike requestLoginLink's specific "not
// invited" message, a password attempt shouldn't tell a guesser which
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

// currentPassword is required once a password already exists; a user who
// has never set one (magic-link only, so far) just picks their first.
export async function setPassword(userId: string, newPassword: string, currentPassword?: string): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new AuthInputError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }

  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new AuthInputError('User not found');

  if (user.passwordHash) {
    if (!currentPassword || !verifyPassword(currentPassword, user.passwordHash)) {
      throw new AuthInputError('Current password is incorrect');
    }
  }

  await prisma.user.update({ where: { id: userId }, data: { passwordHash: hashPassword(newPassword) } });
}
