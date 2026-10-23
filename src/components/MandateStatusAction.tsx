'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { MandateStatus } from '@prisma/client';

// The CFO's buttons on a mandate row — sign off a pending one, or
// suspend/reactivate. Only rendered for the CFO / an active Deputy CFO.
export default function MandateStatusAction({ mandateId, status }: { mandateId: string; status: MandateStatus }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/mandates/${mandateId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          status === 'PENDING_CFO' ? { action: 'signoff' } : { status: status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE' }
        ),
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

  const label = status === 'PENDING_CFO' ? 'Sign off' : status === 'ACTIVE' ? 'Suspend' : 'Reactivate';

  return (
    <div>
      <button className={status === 'ACTIVE' ? 'danger' : status === 'PENDING_CFO' ? 'primary' : 'secondary'} disabled={busy} onClick={act}>
        {busy ? '…' : label}
      </button>
      {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
    </div>
  );
}
