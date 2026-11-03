'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function SetPasswordForm({ token, submitLabel }: { token: string; submitLabel: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password !== confirm) {
      setError('The passwords don’t match');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/auth/set-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      router.push('/');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <div className="field-row">
        <label htmlFor="sp-new">Password (min. 8 characters)</label>
        <input id="sp-new" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus />
      </div>
      <div className="field-row">
        <label htmlFor="sp-confirm">Repeat password</label>
        <input id="sp-confirm" type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !password}>
          {busy ? 'Saving…' : submitLabel}
        </button>
      </div>
    </form>
  );
}
