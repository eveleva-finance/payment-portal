'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import type { BudgetOwnerOption } from './CostCentreForm';
import IconButton from './IconButton';

export default function CostCentreOwnerAction({
  costCentreId,
  costCentreName,
  currentOwnerName,
  budgetOwners,
}: {
  costCentreId: string;
  costCentreName: string;
  currentOwnerName: string | null;
  budgetOwners: BudgetOwnerOption[];
}) {
  const router = useRouter();
  const options = budgetOwners.filter((u) => u.name.toLowerCase() !== currentOwnerName?.toLowerCase());
  const [ownerUserId, setOwnerUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function act() {
    const next = options.find((u) => u.id === ownerUserId);
    if (!next) return;
    if (
      !window.confirm(
        `Make ${next.name} the owner of ${costCentreName}? Requests waiting for ${costCentreName}'s approval will go to ${next.name}.`
      )
    )
      return;
    await save(ownerUserId, 'Failed to change the owner');
  }

  async function remove() {
    if (
      !window.confirm(
        `Remove ${currentOwnerName} as the owner of ${costCentreName}? Until a new owner is set, ${costCentreName}'s requests skip owner approval and go to the CFO.`
      )
    )
      return;
    await save(null, 'Failed to remove the owner');
  }

  async function save(nextOwnerUserId: string | null, failure: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/cost-centres/${costCentreId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ownerUserId: nextOwnerUserId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || failure);
      setOwnerUserId('');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {!options.length && <span className="hint">No other Budget Owner accounts</span>}
        {options.length > 0 && (
          <>
            <select
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
              aria-label={`New owner for ${costCentreName}`}
            >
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
          </>
        )}
        {currentOwnerName && (
          <IconButton icon="userOff" label="Remove owner" tone="danger" disabled={busy} onClick={remove} />
        )}
      </div>
      {error && (
        <div className="hint" style={{ color: 'var(--red)' }}>
          {error}
        </div>
      )}
    </div>
  );
}
