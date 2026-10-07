'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CfoDeputyRevokeAction({ activationId }: { activationId: string }) {
  const router = useRouter();
  const [actor, setActor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/delegations/cfo/${activationId}/revoke`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actor }),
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
    <div>
      <div style={{ display: 'flex', gap: 6 }}>
        <input type="text" placeholder="CEO or CFO name" value={actor} onChange={(e) => setActor(e.target.value)} style={{ width: 140 }} />
        <button className="danger" disabled={busy} onClick={act}>
          {busy ? '…' : 'Revoke'}
        </button>
      </div>
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
    </div>
  );
}
