// Outbound email: invitations and password resets only.
//
// Render's free web services block all outbound SMTP (ports 25/465/587)
// since 2025-09-26 — connections are silently dropped and time out — so on
// Render the email has to go over HTTPS. Backends, first configured wins:
//   1. Brevo HTTPS API (BREVO_API_KEY + MAIL_FROM) — works on Render free.
//      MAIL_FROM must be a sender verified in Brevo (Senders, domains &
//      dedicated IPs → Senders), or on a domain authenticated there.
//   2. Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD) — only where outbound
//      SMTP is allowed (a paid Render instance, or local dev).
//   3. Nothing set: the link is logged to the server console (local dev).

import nodemailer from 'nodemailer';

export class MailerError extends Error {}

const env = (name: string) => process.env[name]?.trim() || undefined;

const brevoApiKey = env('BREVO_API_KEY');
const mailFrom = env('MAIL_FROM');
const mailFromName = env('MAIL_FROM_NAME') || 'Payment Request Portal';
// Overridable only so the request can be exercised against a local stub.
const brevoApiUrl = env('BREVO_API_URL') || 'https://api.brevo.com/v3/smtp/email';

const gmailUser = env('GMAIL_USER');
const gmailAppPassword = env('GMAIL_APP_PASSWORD');

type Backend = 'brevo' | 'gmail-smtp' | 'console';

// A Brevo key alone selects Brevo — a missing MAIL_FROM is then a visible
// error, never a silent fall-back to (blocked) Gmail SMTP.
const backend: Backend = brevoApiKey ? 'brevo' : gmailUser && gmailAppPassword ? 'gmail-smtp' : 'console';

const smtpTransporter =
  backend === 'gmail-smtp'
    ? nodemailer.createTransport({
        service: 'gmail',
        auth: { user: gmailUser, pass: gmailAppPassword },
        // Without these, a blocked SMTP port waits on the OS TCP timeout.
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      })
    : null;

async function sendViaBrevo(to: string, name: string, subject: string, text: string): Promise<void> {
  if (!mailFrom) {
    throw new MailerError('BREVO_API_KEY is set but MAIL_FROM is not — add MAIL_FROM (your Brevo-verified sender) in Render → Environment.');
  }
  let res: Response;
  try {
    res = await fetch(brevoApiUrl, {
      method: 'POST',
      headers: { 'api-key': brevoApiKey!, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: { name: mailFromName, email: mailFrom },
        to: [{ email: to, name }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new MailerError(`Could not reach Brevo (${err instanceof Error ? err.message : String(err)}).`);
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { code?: string; message?: string } | null;
    throw new MailerError(`Brevo rejected the email (HTTP ${res.status} ${body?.code ?? ''}: ${body?.message ?? 'no details'}).`);
  }
}

async function sendViaGmailSmtp(to: string, subject: string, text: string): Promise<void> {
  try {
    await smtpTransporter!.sendMail({ from: gmailUser, to, subject, text });
  } catch (err) {
    const code = (err as { code?: string }).code ?? 'unknown';
    const reason = (err as { response?: string }).response ?? (err instanceof Error ? err.message : String(err));
    const hint =
      code === 'ETIMEDOUT'
        ? ' Outbound SMTP is blocked on Render free instances. The running app does not see BREVO_API_KEY — check its exact name in Render → Environment and redeploy after saving.'
        : '';
    throw new MailerError(`Could not send the login email via Gmail SMTP (${code}: ${reason}).${hint}`);
  }
}

async function deliver(to: string, name: string, subject: string, text: string, link: string): Promise<void> {
  if (backend === 'console') {
    console.error(`[mailer] No email backend configured — "${subject}" for ${to}:\n${link}`);
    return;
  }

  try {
    if (backend === 'brevo') await sendViaBrevo(to, name, subject, text);
    else await sendViaGmailSmtp(to, subject, text);
  } catch (err) {
    console.error(`[mailer] ${backend} failed for ${to}:`, err, `\nLink: ${link}`);
    throw err;
  }
}

export async function sendInvitationEmail(
  to: string,
  name: string,
  link: string,
  roleLabel: string,
  invitedBy: string | null
): Promise<void> {
  const subject = 'You’re invited to the Payment Request Portal';
  const text = [
    `Hi ${name},`,
    '',
    `${invitedBy ?? 'An administrator'} has invited you to the Payment Request Portal as ${roleLabel}.`,
    '',
    'To accept, open this link and choose your password:',
    link,
    '',
    'The link is valid for 7 days. After that, use "Forgot password?" on the sign-in page to get a new one.',
    'From then on you sign in with this email address and your password.',
  ].join('\n');
  await deliver(to, name, subject, text, link);
}

export async function sendPasswordResetEmail(to: string, name: string, link: string): Promise<void> {
  const subject = 'Reset your Payment Request Portal password';
  const text = [
    `Hi ${name},`,
    '',
    'Open this link to choose a new password for the Payment Request Portal:',
    link,
    '',
    'The link is valid for 1 hour. If you didn’t ask for this, you can ignore this email — your password stays the same.',
  ].join('\n');
  await deliver(to, name, subject, text, link);
}

// One line for the /users page, so what the running app actually sees is
// visible without reading server logs.
export function mailerStatus(): { ok: boolean; text: string } {
  if (backend === 'brevo') {
    return mailFrom
      ? { ok: true, text: `Brevo API, sending from ${mailFrom}` }
      : { ok: false, text: 'Brevo API key found, but MAIL_FROM is not set — emails will fail until it is added.' };
  }
  if (backend === 'gmail-smtp') {
    return { ok: false, text: `Gmail SMTP (${gmailUser}) — blocked on Render free instances; BREVO_API_KEY is not set in this running app.` };
  }
  return { ok: false, text: 'No email service configured — invitation and reset links are only shown on screen.' };
}
