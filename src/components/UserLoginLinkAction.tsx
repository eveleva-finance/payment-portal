'use client';

import { useState } from 'react';
import LoginLinkBox, { type LoginLinkInfo } from './LoginLinkBox';

export default function UserLoginLinkAction({ userId, invited }: { userId: string; invited: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<LoginLinkInfo | null>(null);

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${userId}/login-link`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
      setLink(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button className="secondary" disabled={busy} onClick={act}>
        {busy ? '…' : invited ? 'Resend invitation' : 'Send password reset'}
      </button>
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
      {link && <LoginLinkBox info={link} />}
    </div>
  );
}
