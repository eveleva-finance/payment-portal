'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export interface BudgetOwnerOption {
  id: string;
  name: string;
}

export default function CostCentreForm({
  budgetOwners,
  suggestions,
  onSuccess,
}: {
  budgetOwners: BudgetOwnerOption[];
  suggestions: string[]; // names offered in the dropdown; any other can be typed
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [ownerUserId, setOwnerUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/cost-centres', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, ownerUserId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add the cost centre');
      setName('');
      setOwnerUserId('');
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
      {budgetOwners.length === 0 && (
        <p className="hint">No active Budget Owner users yet — ask a Super Admin to invite one at /users.</p>
      )}
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="cc-name">Department / cost centre</label>
          <input
            id="cc-name"
            type="text"
            list="cc-name-options"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Choose from the list or type a new one"
            autoComplete="off"
          />
          <datalist id="cc-name-options">
            {suggestions.map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
        </div>
        <div className="field-row">
          <label htmlFor="cc-owner">Budget owner</label>
          <select id="cc-owner" value={ownerUserId} onChange={(e) => setOwnerUserId(e.target.value)}>
            <option value="">— select —</option>
            {budgetOwners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Adding…' : 'Add department'}
        </button>
      </div>
    </form>
  );
}
