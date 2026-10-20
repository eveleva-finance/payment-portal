// Outbound email, for login links only.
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

const brevoApiKey = process.env.BREVO_API_KEY;
const mailFrom = process.env.MAIL_FROM;
const mailFromName = process.env.MAIL_FROM_NAME || 'Payment Request Portal';
// Overridable only so the request can be exercised against a local stub.
const brevoApiUrl = process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email';

const gmailUser = process.env.GMAIL_USER;
const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

type Backend = 'brevo' | 'gmail-smtp' | 'console';

const backend: Backend = brevoApiKey && mailFrom ? 'brevo' : gmailUser && gmailAppPassword ? 'gmail-smtp' : 'console';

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
    const hint = code === 'ETIMEDOUT' ? ' Outbound SMTP is blocked on Render free instances — use BREVO_API_KEY instead.' : '';
    throw new MailerError(`Could not send the login email via Gmail SMTP (${code}: ${reason}).${hint}`);
  }
}

export async function sendLoginLinkEmail(to: string, name: string, loginUrl: string): Promise<void> {
  const subject = 'Your Payment Request Portal login link';
  const text = `Hi ${name},\n\nUse this link to sign in to the Payment Request Portal:\n${loginUrl}\n\nThis link expires in 15 minutes and can only be used once.`;

  if (backend === 'console') {
    console.error(`[mailer] No email backend configured — login link for ${to}:\n${loginUrl}`);
    return;
  }

  try {
    if (backend === 'brevo') await sendViaBrevo(to, name, subject, text);
    else await sendViaGmailSmtp(to, subject, text);
  } catch (err) {
    console.error(`[mailer] ${backend} failed for ${to}:`, err, `\nLink: ${loginUrl}`);
    throw err;
  }
}

export function mailerBackend(): Backend {
  return backend;
}
