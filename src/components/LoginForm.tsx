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

  const usePassword = password.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(usePassword ? '/api/auth/login-password' : '/api/auth/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(usePassword ? { email, password } : { email }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);

      if (usePassword) {
        router.push('/');
        router.refresh();
        return;
      }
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
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <div className="field-row">
        <label htmlFor="login-email">Email</label>
        <input
          id="login-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@company.com"
          autoComplete="email"
          autoFocus
        />
      </div>
      <div className="field-row">
        <label htmlFor="login-password">Password — only if you&apos;ve already set one at /account</label>
        <input
          id="login-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
        />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !email}>
          {busy ? 'Please wait…' : usePassword ? 'Log in' : 'Send me a login link'}
        </button>
      </div>
      <p className="hint">First time here? Leave the password empty — you&apos;ll get a one-time link by email.</p>
    </form>
  );
}
