'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Modal from './Modal';

export default function PayerEntityCreateModal() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/payer-entities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add the payer entity');
      setName('');
      setOpen(false);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="primary" onClick={() => setOpen(true)}>
        + Add payer entity
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Add a payer entity">
        <form onSubmit={handleSubmit}>
          {error && <div className="error-banner">{error}</div>}
          <div className="field-row">
            <label htmlFor="pe-name">Short name</label>
            <input
              id="pe-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Provectus IT, inc."
              maxLength={120}
            />
            <p className="hint">The name as it appears on invoices' bill-to line — that's how it's recognized.</p>
          </div>
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>
              {busy ? 'Adding…' : 'Add payer entity'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
