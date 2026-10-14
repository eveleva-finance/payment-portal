'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginForm({ initialError }: { initialError?: string }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [sent, setSent] = useState(false);

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/login-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to log in');
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setBusy(false);
    }
  }

  async function handleRequestLink() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send the login link');
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="notice notice-good">
        Check <strong>{email}</strong> for a login link. It expires in 15 minutes and works once.
      </div>
    );
  }

  return (
    <form onSubmit={handlePasswordLogin}>
      {error && <div className="error-banner">{error}</div>}
      <div className="field-row">
        <label htmlFor="login-email">Email</label>
        <input
          id="login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          autoFocus
        />
      </div>
      <div className="field-row">
        <label htmlFor="login-password">Password (optional — leave blank to use a login link instead)</label>
        <input
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !email || !password}>
          {busy ? '…' : 'Log in'}
        </button>
        <button type="button" className="secondary" disabled={busy || !email} onClick={handleRequestLink}>
          {busy ? '…' : 'Send me a login link'}
        </button>
      </div>
    </form>
  );
}
