'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function CfoDeputyForm({ onSuccess }: { onSuccess?: () => void }) {
  const router = useRouter();
  const [mode, setMode] = useState<'STANDING' | 'ABSENCE'>('ABSENCE');
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [activatedBy, setActivatedBy] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/delegations/cfo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, startsOn, endsOn, activatedBy, reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to activate the deputy');
      setReason('');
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
      <p className="hint">
        The one named deputy (<code>DEPUTY_CFO_NAME</code> in <code>src/lib/roles.ts</code>) may then act anywhere
        the CFO can — CFO Decision, mandate creation and suspend/reactivate — exactly like the CFO themselves. Only
        the CEO or the CFO may activate the deputy.
      </p>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="cd-mode">Mode</label>
          <select id="cd-mode" value={mode} onChange={(e) => setMode(e.target.value as 'STANDING' | 'ABSENCE')}>
            <option value="ABSENCE">Absence (dated window)</option>
            <option value="STANDING">Standing (always)</option>
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="cd-by">Activated by</label>
          <input id="cd-by" type="text" value={activatedBy} onChange={(e) => setActivatedBy(e.target.value)} placeholder="e.g. Dana Whitfield" />
        </div>
      </div>
      {mode === 'ABSENCE' && (
        <div className="row-2">
          <div className="field-row">
            <label htmlFor="cd-start">Starts on</label>
            <input id="cd-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </div>
          <div className="field-row">
            <label htmlFor="cd-end">Ends on</label>
            <input id="cd-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </div>
        </div>
      )}
      <div className="field-row">
        <label htmlFor="cd-reason">Reason (required)</label>
        <input id="cd-reason" type="text" value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Activating…' : 'Activate deputy'}
        </button>
      </div>
    </form>
  );
}
