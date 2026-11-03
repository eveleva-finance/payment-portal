'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { BudgetOwnerOption } from './CostCentreForm';

export default function CostCentreOwnerAction({
  costCentreId,
  costCentreName,
  currentOwnerName,
  budgetOwners,
}: {
  costCentreId: string;
  costCentreName: string;
  currentOwnerName: string;
  budgetOwners: BudgetOwnerOption[];
}) {
  const router = useRouter();
  const options = budgetOwners.filter((u) => u.name.toLowerCase() !== currentOwnerName.toLowerCase());
  const [ownerUserId, setOwnerUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    const next = options.find((u) => u.id === ownerUserId);
    if (!next) return;
    if (!window.confirm(`Make ${next.name} the owner of ${costCentreName}? Requests waiting for ${costCentreName}'s approval will go to ${next.name}.`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/cost-centres/${costCentreId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerUserId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to change the owner');
      setOwnerUserId('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  if (!options.length) return <span className="hint">No other Budget Owner accounts</span>;

  return (
    <div>
      <div style={{ display: 'flex', gap: 6 }}>
        <select value={ownerUserId} onChange={(e) => setOwnerUserId(e.target.value)} aria-label={`New owner for ${costCentreName}`}>
          <option value="">— new owner —</option>
          {options.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
        <button className="secondary" disabled={busy || !ownerUserId} onClick={act}>
          {busy ? '…' : 'Change owner'}
        </button>
      </div>
      {error && <div className="hint" style={{ color: 'var(--red)' }}>{error}</div>}
    </div>
  );
}
