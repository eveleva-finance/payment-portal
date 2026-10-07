'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export interface OwnerDelegationFormCostCentre {
  id: string;
  name: string;
  ownerName: string;
}

export default function OwnerDelegationForm({
  costCentres,
  onSuccess,
}: {
  costCentres: OwnerDelegationFormCostCentre[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [fromOwnerName, setFromOwnerName] = useState('');
  const [toName, setToName] = useState('');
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
        // §7: self-service — the owner is always the one creating their own delegation.
        body: JSON.stringify({ fromOwnerName, toName, costCentreId, startsOn, endsOn, createdBy: fromOwnerName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create the delegation');
      setToName('');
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
      <p className="hint">Only the budget owner themselves may set up their own delegation.</p>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="od-from">You (the budget owner)</label>
          <input id="od-from" type="text" value={fromOwnerName} onChange={(e) => setFromOwnerName(e.target.value)} placeholder="e.g. Avery Chen" />
        </div>
        <div className="field-row">
          <label htmlFor="od-to">Delegate to</label>
          <input id="od-to" type="text" value={toName} onChange={(e) => setToName(e.target.value)} />
        </div>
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
