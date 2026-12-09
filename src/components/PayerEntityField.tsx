'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export interface PayerEntityOption {
  id: string;
  name: string;
}

// The request's payer entity: a dropdown of the active entities for the FC
// and the Payment Officer (saved as soon as one is picked, and journalled),
// plain text for everyone else. See src/lib/payerEntities.ts.
export default function PayerEntityField({
  requestId,
  current,
  options,
  canChange,
}: {
  requestId: string;
  current: PayerEntityOption | null;
  options: PayerEntityOption[];
  canChange: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canChange) {
    return current ? (
      <>{current.name}</>
    ) : (
      <span className="payer-missing">Not recognized on the invoice — the FC will choose it</span>
    );
  }

  // A deactivated entity still on the request stays visible as the current choice.
  const choices = current && !options.some((o) => o.id === current.id) ? [current, ...options] : options;

  async function choose(payerEntityId: string) {
    if (!payerEntityId || payerEntityId === current?.id) return;
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/requests/${requestId}/payer-entity`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ payerEntityId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to change the payer entity');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <select
        aria-label="Payer entity"
        className={current ? 'payer-select' : 'payer-select missing'}
        value={current?.id ?? ''}
        disabled={busy}
        onChange={(e) => choose(e.target.value)}
      >
        {!current && <option value="">— not recognized, choose —</option>}
        {choices.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
