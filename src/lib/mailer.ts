// Outbound email, for login links only. Gmail SMTP via nodemailer, the
// same env-optional-fallback pattern as src/lib/storage.ts: with no
// GMAIL_* vars set (e.g. running locally without Gmail credentials), the
// link is logged to the server console instead of emailed, so the login
// flow still works end to end during development.

import nodemailer from 'nodemailer';

const gmailUser = process.env.GMAIL_USER;
const gmailAppPassword = process.env.GMAIL_APP_PASSWORD;

const useGmail = Boolean(gmailUser && gmailAppPassword);

const transporter = useGmail
  ? nodemailer.createTransport({
      service: 'gmail',
      auth: { user: gmailUser, pass: gmailAppPassword },
      // Without these, a blocked or silently dropped SMTP connection waits
      // on the OS TCP timeout (minutes) and the login button just spins.
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    })
  : null;

export async function sendLoginLinkEmail(to: string, name: string, loginUrl: string): Promise<void> {
  const subject = 'Your Payment Request Portal login link';
  const text = `Hi ${name},\n\nUse this link to sign in to the Payment Request Portal:\n${loginUrl}\n\nThis link expires in 15 minutes and can only be used once.`;

  if (!transporter) {
    console.error(`[mailer] GMAIL_USER/GMAIL_APP_PASSWORD not set — login link for ${to}:\n${loginUrl}`);
    return;
  }

  try {
    await transporter.sendMail({ from: gmailUser, to, subject, text });
  } catch (err) {
    // The link is still logged so an admin can hand it over manually while
    // the Gmail credentials are being fixed.
    console.error(`[mailer] Failed to send login link to ${to}:`, err, `\nLink: ${loginUrl}`);
    const code = (err as { code?: string; responseCode?: number }).code ?? 'unknown';
    const reason = (err as { response?: string }).response ?? (err instanceof Error ? err.message : String(err));
    throw new MailerError(`Could not send the login email (${code}: ${reason}).`);
  }
}

export class MailerError extends Error {}

export function mailerBackend(): 'gmail-smtp' | 'console' {
  return useGmail ? 'gmail-smtp' : 'console';
}
