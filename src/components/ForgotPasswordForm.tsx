'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<'INVITE' | 'RESET' | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setSent(data.purpose);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="notice notice-good">
        {sent === 'INVITE'
          ? `You haven't accepted your invitation yet, so we've sent it to ${email} again. Its link is valid for 7 days.`
          : `We've emailed ${email} a link to choose a new password. It's valid for 1 hour.`}
        <p>
          Nothing arrived? Check your spam folder, or ask your Super Admin for the link — they can see it on the Users
          page. <Link href="/login">Back to sign in</Link>
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <div className="field-row">
        <label htmlFor="fp-email">Email</label>
        <input id="fp-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" autoFocus />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !email}>
          {busy ? 'Sending…' : 'Email me a link'}
        </button>
        <Link href="/login" className="hint" style={{ alignSelf: 'center' }}>
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
