'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function MandateStatusAction({ mandateId, status }: { mandateId: string; status: 'ACTIVE' | 'SUSPENDED' }) {
  const router = useRouter();
  const [actor, setActor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const next = status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/mandates/${mandateId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: next, actor }),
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
        <input
          type="text"
          placeholder="CFO name"
          value={actor}
          onChange={(e) => setActor(e.target.value)}
          style={{ width: 120 }}
        />
        <button className={status === 'ACTIVE' ? 'danger' : 'secondary'} disabled={busy} onClick={act}>
          {busy ? '…' : status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
        </button>
      </div>
      {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
    </div>
  );
}
