'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CurrencyInput from './CurrencyInput';

export interface MandateFormCostCentre {
  id: string;
  name: string;
  ownerName: string;
}

const EMPTY = {
  name: '',
  vendorName: '',
  currency: '',
  amount: '',
  tolerancePct: '',
  periodicity: 'MONTHLY',
  maxDrawsPerPeriod: '1',
  costCentreId: '',
  validFrom: '',
  validTo: '',
  ownerApprovedBy: '',
  cfoApprovedBy: '',
  approvalEvidence: '',
};

export default function MandateForm({
  costCentres,
  onSuccess,
}: {
  costCentres: MandateFormCostCentre[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function set<K extends keyof typeof EMPTY>(key: K, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/mandates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to create the mandate');
      setValues(EMPTY);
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
          <label htmlFor="m-name">Name</label>
          <input id="m-name" type="text" value={values.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kyiv office rent — 2026" />
        </div>
        <div className="field-row">
          <label htmlFor="m-vendor">Vendor (exact name as on a past invoice)</label>
          <input id="m-vendor" type="text" value={values.vendorName} onChange={(e) => set('vendorName', e.target.value)} />
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-currency">Currency (ISO)</label>
          <CurrencyInput id="m-currency" value={values.currency} onChange={(v) => set('currency', v)} />
        </div>
        <div className="field-row">
          <label htmlFor="m-amount">Approved amount</label>
          <input id="m-amount" type="text" inputMode="decimal" value={values.amount} onChange={(e) => set('amount', e.target.value)} />
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-tolerance">Tolerance % (blank = routing_config default)</label>
          <input id="m-tolerance" type="text" inputMode="decimal" value={values.tolerancePct} onChange={(e) => set('tolerancePct', e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="m-max-draws">Max draws per period</label>
          <input id="m-max-draws" type="text" inputMode="numeric" value={values.maxDrawsPerPeriod} onChange={(e) => set('maxDrawsPerPeriod', e.target.value)} />
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-periodicity">Periodicity</label>
          <select id="m-periodicity" value={values.periodicity} onChange={(e) => set('periodicity', e.target.value)}>
            <option value="MONTHLY">Monthly</option>
            <option value="QUARTERLY">Quarterly</option>
            <option value="SEMIANNUAL">Semiannual</option>
            <option value="ANNUAL">Annual</option>
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="m-cost-centre">Cost centre</label>
          <select id="m-cost-centre" value={values.costCentreId} onChange={(e) => set('costCentreId', e.target.value)}>
            <option value="">— select —</option>
            {costCentres.map((cc) => (
              <option key={cc.id} value={cc.id}>
                {cc.name} ({cc.ownerName})
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-valid-from">Valid from</label>
          <input id="m-valid-from" type="date" value={values.validFrom} onChange={(e) => set('validFrom', e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="m-valid-to">Valid to (required)</label>
          <input id="m-valid-to" type="date" value={values.validTo} onChange={(e) => set('validTo', e.target.value)} />
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-owner">Budget owner sign-off (must match the cost centre's owner)</label>
          <input id="m-owner" type="text" value={values.ownerApprovedBy} onChange={(e) => set('ownerApprovedBy', e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="m-cfo">CFO sign-off</label>
          <input id="m-cfo" type="text" value={values.cfoApprovedBy} onChange={(e) => set('cfoApprovedBy', e.target.value)} placeholder="e.g. Sam Osei" />
        </div>
      </div>
      <div className="field-row">
        <label htmlFor="m-evidence">Approval evidence (the contract or schedule this rests on)</label>
        <textarea id="m-evidence" value={values.approvalEvidence} onChange={(e) => set('approvalEvidence', e.target.value)} />
      </div>
      <div className="actions">
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Creating…' : 'Create mandate'}
        </button>
      </div>
    </form>
  );
}
