'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

export default function UploadForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [requesterName, setRequesterName] = useState('Demo Requester');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Choose a PDF invoice file');
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.set('file', file);
      form.set('requesterName', requesterName);
      const res = await fetch('/api/requests', { method: 'POST', body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to upload the invoice');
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
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="requesterName">Requester</label>
          <input
            id="requesterName"
            type="text"
            value={requesterName}
            onChange={(e) => setRequesterName(e.target.value)}
          />
        </div>
        <div className="field-row">
          <label htmlFor="file">PDF invoice</label>
          <input id="file" type="file" accept="application/pdf" ref={fileRef} />
        </div>
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Uploading and extracting…' : 'Upload invoice'}
        </button>
      </div>
      <p className="hint">
        The system will read the PDF&apos;s text layer and fill in the amount, currency, vendor and bank details
        itself — you review them on the next screen.
      </p>
    </form>
  );
}
