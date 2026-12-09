'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Modal from './Modal';
import IconButton from './IconButton';

// The card's fields, as the API takes them (aliases one per line here).
export interface PayerEntityFields {
  name: string;
  legalName: string;
  country: string;
  taxId: string;
  currency: string;
  vatStatus: string;
  aliases: string;
  address: string;
  bankAccounts: string;
  signatory: string;
  code1c: string;
  notes: string;
}

const EMPTY: PayerEntityFields = {
  name: '',
  legalName: '',
  country: '',
  taxId: '',
  currency: '',
  vatStatus: '',
  aliases: '',
  address: '',
  bankAccounts: '',
  signatory: '',
  code1c: '',
  notes: '',
};

// Suggestions only — any value can be typed.
const COUNTRIES = ['Ukraine', 'United States', 'Canada', 'Costa Rica', 'Poland'];
const CURRENCIES = ['UAH', 'USD', 'EUR', 'CAD', 'CRC', 'PLN'];
const VAT_STATUSES = ['VAT payer', 'Not a VAT payer', 'Single tax — group 2', 'Single tax — group 3'];

const TAX_ID_HINTS: Record<string, string> = {
  Ukraine: 'ЄДРПОУ (8 digits) for a company, ІПН (10 digits) for a ФОП.',
  'United States': 'EIN, e.g. 12-3456789.',
  Canada: 'Business Number (BN), 9 digits.',
  'Costa Rica': 'Cédula jurídica, e.g. 3-101-123456.',
};

// Adds a payer entity (no `entity`) or edits one (with `entity`). Every
// field but the short name is optional — filled in as Finance has it.
export default function PayerEntityModal({ entity }: { entity?: PayerEntityFields & { id: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<PayerEntityFields>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idp = entity ? `pe-${entity.id}` : 'pe-new';

  function show() {
    setValues(entity ? { ...EMPTY, ...entity } : EMPTY);
    setError(null);
    setOpen(true);
  }

  const field = (key: keyof PayerEntityFields) => ({
    id: `${idp}-${key}`,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setValues((v) => ({ ...v, [key]: key === 'currency' ? e.target.value.toUpperCase() : e.target.value })),
  });

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(entity ? `/api/payer-entities/${entity.id}` : '/api/payer-entities', {
        method: entity ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values, aliases: values.aliases.split('\n') }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save the payer entity');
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
      {entity ? (
        <IconButton icon="edit" label="Edit details" onClick={show} />
      ) : (
        <button type="button" className="primary" onClick={show}>
          + Add payer entity
        </button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={entity ? `Edit payer entity — ${entity.name}` : 'Add a payer entity'}
      >
        {open && (
          <form onSubmit={save}>
            {error && <div className="error-banner">{error}</div>}

            <h3 className="form-section">Identity</h3>
            <div className="row-2">
              <div className="field-row">
                <label htmlFor={`${idp}-name`}>
                  Short name<span className="req">*</span>
                </label>
                <input type="text" {...field('name')} maxLength={120} placeholder="e.g. Provectus IT, inc." />
              </div>
              <div className="field-row">
                <label htmlFor={`${idp}-country`}>Country</label>
                <input type="text" {...field('country')} maxLength={60} list={`${idp}-countries`} />
                <datalist id={`${idp}-countries`}>
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="field-row">
              <label htmlFor={`${idp}-legalName`}>Full legal name</label>
              <input
                type="text"
                {...field('legalName')}
                maxLength={250}
                placeholder="e.g. Товариство з обмеженою відповідальністю «ДАТА РУМ»"
              />
            </div>
            <div className="row-2">
              <div className="field-row">
                <label htmlFor={`${idp}-taxId`}>Tax ID</label>
                <input type="text" className="mono" {...field('taxId')} maxLength={40} />
                <p className="hint">{TAX_ID_HINTS[values.country] ?? 'The registration or tax number.'}</p>
              </div>
              <div className="field-row">
                <label htmlFor={`${idp}-currency`}>Base currency</label>
                <input
                  type="text"
                  className="mono"
                  {...field('currency')}
                  maxLength={3}
                  list={`${idp}-currencies`}
                  placeholder="e.g. UAH"
                />
                <datalist id={`${idp}-currencies`}>
                  {CURRENCIES.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
            </div>
            <div className="row-2">
              <div className="field-row">
                <label htmlFor={`${idp}-vatStatus`}>VAT status</label>
                <input type="text" {...field('vatStatus')} maxLength={120} list={`${idp}-vat`} />
                <datalist id={`${idp}-vat`}>
                  {VAT_STATUSES.map((v) => (
                    <option key={v} value={v} />
                  ))}
                </datalist>
              </div>
              <div className="field-row">
                <label htmlFor={`${idp}-code1c`}>1C code</label>
                <input type="text" className="mono" {...field('code1c')} maxLength={40} />
              </div>
            </div>

            <h3 className="form-section">Recognition on invoices</h3>
            <div className="field-row">
              <label htmlFor={`${idp}-aliases`}>Other spellings</label>
              <textarea {...field('aliases')} rows={3} placeholder={'Provectus IT Inc\nПровектус Ай Ті'} />
              <p className="hint">
                One per line — how vendors write this entity on the bill-to line. The tax ID, when found on the invoice,
                is recognised too.
              </p>
            </div>

            <h3 className="form-section">Details</h3>
            <div className="field-row">
              <label htmlFor={`${idp}-address`}>Legal address</label>
              <textarea {...field('address')} rows={2} maxLength={300} />
            </div>
            <div className="field-row">
              <label htmlFor={`${idp}-bankAccounts`}>Bank accounts</label>
              <textarea
                {...field('bankAccounts')}
                rows={3}
                maxLength={1000}
                className="mono"
                placeholder="UA… IBAN · bank name · SWIFT"
              />
              <p className="hint">One account per line: IBAN or account number, bank, SWIFT.</p>
            </div>
            <div className="row-2">
              <div className="field-row">
                <label htmlFor={`${idp}-signatory`}>Signatory</label>
                <input type="text" {...field('signatory')} maxLength={120} placeholder="Director's name" />
              </div>
            </div>
            <div className="field-row">
              <label htmlFor={`${idp}-notes`}>Notes</label>
              <textarea {...field('notes')} rows={2} maxLength={1000} />
            </div>

            <div className="actions">
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Saving…' : entity ? 'Save changes' : 'Add payer entity'}
              </button>
              <button type="button" className="secondary" onClick={() => setOpen(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
