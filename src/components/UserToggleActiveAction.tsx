'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import IconButton from './IconButton';

export default function UserToggleActiveAction({ userId, active }: { userId: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Action failed');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="row-action">
      <IconButton
        icon={active ? 'userOff' : 'userOn'}
        label={active ? 'Deactivate user' : 'Reactivate user'}
        tone={active ? 'danger' : 'success'}
        disabled={busy}
        onClick={act}
      />
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
    </div>
  );
}
