'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function RequesterQuickSignIn() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/auth/requester-signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, name }),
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
        <label htmlFor="rq-email">Email (any)</label>
        <input id="rq-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@gmail.com" autoComplete="email" />
      </div>
      <div className="field-row">
        <label htmlFor="rq-name">Your name — first time only</label>
        <input id="rq-name" type="text" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy || !email}>
          {busy ? 'Signing in…' : 'Continue'}
        </button>
      </div>
    </form>
  );
}
