'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CostCentreForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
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
        body: JSON.stringify({ name, ownerName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add the cost centre');
      setName('');
      setOwnerName('');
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
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="cc-name">Department / cost centre</label>
          <input id="cc-name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Marketing" />
        </div>
        <div className="field-row">
          <label htmlFor="cc-owner">Budget owner</label>
          <input id="cc-owner" type="text" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="e.g. Jordan Smith" />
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
