'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import IconButton from './IconButton';

export default function UserCancelInviteAction({ userId, userName }: { userId: string; userName: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    if (!window.confirm(`Cancel ${userName}'s invitation? Their link stops working and they're removed from this list.`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${userId}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to cancel the invitation');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row-action">
      <IconButton icon="cancel" label="Cancel invitation" tone="danger" disabled={busy} onClick={act} />
      {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
    </div>
  );
}
