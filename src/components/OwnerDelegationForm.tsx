'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export interface OwnerDelegationFormCostCentre {
  id: string;
  name: string;
  ownerName: string;
}

export interface DelegateOption {
  id: string;
  name: string;
}

export default function OwnerDelegationForm({
  costCentres,
  delegates,
  onSuccess,
}: {
  costCentres: OwnerDelegationFormCostCentre[];
  delegates: DelegateOption[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [toUserId, setToUserId] = useState('');
  const [costCentreId, setCostCentreId] = useState('');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/delegations/owner', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // §7: self-service — the signed-in owner delegates their own cost centres.
        body: JSON.stringify({ toUserId, costCentreId, startsOn, endsOn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create the delegation');
      setToUserId('');
      setCostCentreId('');
      setStartsOn('');
      setEndsOn('');
      router.refresh();
      onSuccess?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <p className="hint">While it lasts, the delegate may approve, reject or return requests for these cost centres.</p>
      <div className="field-row">
        <label htmlFor="od-to">Delegate to</label>
        <select id="od-to" value={toUserId} onChange={(e) => setToUserId(e.target.value)}>
          <option value="">— select —</option>
          {delegates.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field-row">
        <label htmlFor="od-cc">Cost centre (blank = every cost centre you own)</label>
        <select id="od-cc" value={costCentreId} onChange={(e) => setCostCentreId(e.target.value)}>
          <option value="">— all of mine —</option>
          {costCentres.map((cc) => (
            <option key={cc.id} value={cc.id}>
              {cc.name} ({cc.ownerName})
            </option>
          ))}
        </select>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="od-start">Starts on</label>
          <input id="od-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="od-end">Ends on</label>
          <input id="od-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create delegation'}
        </button>
      </div>
    </form>
  );
}
