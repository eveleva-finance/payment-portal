'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { NO_INVOICE_REASONS, findNoInvoiceReason } from '@/lib/noInvoiceReasons';

export default function NoInvoiceForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter();
  const [requesterName, setRequesterName] = useState('Demo Requester');
  const [reasonCode, setReasonCode] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reason = findNoInvoiceReason(reasonCode);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!reason) {
      setError('Select a reason');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/requests/no-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requesterName, reasonCode, note }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create the request');
      onSuccess?.();
      router.push(`/requests/${data.id}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      {error && <div className="error-banner">{error}</div>}
      <p className="hint">
        For a payment that genuinely never produces an invoice — a deposit, a bank charge, a statutory payment.
        Capped at <code>no_invoice_max_usd</code> (editable at /routing-config) and always ends at a CFO approval,
        whatever the amount or category.
      </p>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="ni-requester">Requester</label>
          <input id="ni-requester" type="text" value={requesterName} onChange={(e) => setRequesterName(e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="ni-reason">Reason</label>
          <select id="ni-reason" value={reasonCode} onChange={(e) => setReasonCode(e.target.value)}>
            <option value="">— select —</option>
            {NO_INVOICE_REASONS.map((r) => (
              <option key={r.code} value={r.code}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {reason?.requiresNote && (
        <div className="field-row">
          <label htmlFor="ni-note">Note (required) — what it is, and which FC agreed</label>
          <textarea id="ni-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      )}
      {reason?.requiresDocument && (
        <p className="hint">
          This reason normally has a substitute document (e.g. a contract) attached — this demo has no
          substitute-document upload yet, so proceed without one.
        </p>
      )}
      <div className="actions">
        <button type="submit" className="secondary" disabled={busy}>
          {busy ? 'Creating…' : 'Submit without an invoice'}
        </button>
      </div>
    </form>
  );
}
