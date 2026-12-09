'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function PayerEntityActiveAction({ id, name, active }: { id: string; name: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    if (active && !window.confirm(`Deactivate ${name}? It won't be offered for new requests; requests that already name it keep it.`)) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/payer-entities/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active: !active }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to update the payer entity');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <button type="button" className="secondary" disabled={busy} onClick={toggle}>
        {busy ? '…' : active ? 'Deactivate' : 'Activate'}
      </button>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
