'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import CurrencyInput from './CurrencyInput';
import AmountInput from './AmountInput';
import VendorPicker, { type VendorOption } from './VendorPicker';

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
  approvalEvidence: '',
};

export default function MandateForm({
  costCentres,
  vendors,
  onSuccess,
}: {
  costCentres: MandateFormCostCentre[];
  vendors: VendorOption[];
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vendorError, setVendorError] = useState<string | null>(null);

  function set<K extends keyof typeof EMPTY>(key: K, value: string) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    // Only a vendor already on file can carry a mandate (the route checks
    // this too) — catch a typo here, under the field, before sending.
    const typed = values.vendorName.trim().toLowerCase();
    if (!vendors.some((v) => v.name.toLowerCase() === typed)) {
      setVendorError('Select a vendor from the list');
      document.getElementById('m-vendor')?.focus();
      return;
    }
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
      <p className="hint">
        Creating it is your sign-off as the budget owner. It starts matching invoices only after the CFO signs it off
        here too.
      </p>
      <div className="field-row">
        <label htmlFor="m-name">Name</label>
        <input id="m-name" type="text" value={values.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Kyiv office rent — 2026" />
      </div>
      <div className={vendorError ? 'field-row has-error' : 'field-row'}>
        <label htmlFor="m-vendor">Vendor</label>
        <VendorPicker
          id="m-vendor"
          value={values.vendorName}
          vendors={vendors}
          onChange={(v) => {
            set('vendorName', v);
            setVendorError(null);
          }}
        />
        {vendorError && (
          <div className="field-error" role="alert">
            {vendorError}
          </div>
        )}
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-currency">Currency (ISO)</label>
          <CurrencyInput id="m-currency" value={values.currency} onChange={(v) => set('currency', v)} />
        </div>
        <div className="field-row">
          <label htmlFor="m-amount">Approved amount</label>
          <AmountInput id="m-amount" value={values.amount} onChange={(v) => set('amount', v)} />
        </div>
      </div>
      <div className="row-2">
        <div className="field-row">
          <label htmlFor="m-tolerance">Tolerance % (blank = default from Thresholds)</label>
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
