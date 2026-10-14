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
    })
  : null;

export async function sendLoginLinkEmail(to: string, name: string, loginUrl: string): Promise<void> {
  const subject = 'Your Payment Request Portal login link';
  const text = `Hi ${name},\n\nUse this link to sign in to the Payment Request Portal:\n${loginUrl}\n\nThis link expires in 15 minutes and can only be used once.`;

  if (!transporter) {
    console.error(`[mailer] GMAIL_USER/GMAIL_APP_PASSWORD not set — login link for ${to}:\n${loginUrl}`);
    return;
  }

  await transporter.sendMail({ from: gmailUser, to, subject, text });
}

export function mailerBackend(): 'gmail-smtp' | 'console' {
  return useGmail ? 'gmail-smtp' : 'console';
}
