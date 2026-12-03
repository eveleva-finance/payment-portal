'use client';

import { useState } from 'react';
import LoginLinkBox, { type LoginLinkInfo } from './LoginLinkBox';
import IconButton from './IconButton';

// `invite`: a fresh invitation (envelope); otherwise a set-password / reset link (key).
export default function UserLoginLinkAction({
  userId,
  label,
  invite,
}: {
  userId: string;
  label: string;
  invite: boolean;
}) {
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
    <div className="row-action">
      <IconButton icon={invite ? 'mail' : 'key'} label={label} disabled={busy} onClick={act} />
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
      {link && <LoginLinkBox info={link} />}
    </div>
  );
}
