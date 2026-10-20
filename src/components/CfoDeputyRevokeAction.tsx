'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CfoDeputyRevokeAction({ activationId }: { activationId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/delegations/cfo/${activationId}/revoke`, { method: 'POST' });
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
      <button className="danger" disabled={busy} onClick={act}>
        {busy ? '…' : 'Revoke'}
      </button>
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
    </div>
  );
}
