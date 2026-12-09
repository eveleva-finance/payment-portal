'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import AmountInput from './AmountInput';
import DateRangeField from './DateRangeField';

export interface RequestFilterValues {
  q: string;
  requester: string;
  costCentre: string;
  payerEntity: string; // payer entity id
  currency: string;
  amount: string; // exact amount
  amountMin: string;
  amountMax: string;
  from: string; // submitted on/after, YYYY-MM-DD
  to: string; // submitted on/before, YYYY-MM-DD
  payFrom: string; // payment date on/after (paid, or scheduled while to be paid)
  payTo: string; // payment date on/before
  noInvoice: string; // '1' or ''
}

type AmountMode = 'any' | 'exact' | 'range';

// The filter row on the Requests list. Filters live in the URL (the page
// reads them on the server), so a filtered list survives a refresh, the
// back button, and can be shared as a link.
export default function RequestFilters({
  initial,
  status,
  requesters,
  currencies,
  costCentres,
  payerEntities,
}: {
  initial: RequestFilterValues;
  status: string;
  requesters: string[];
  currencies: string[];
  costCentres: { id: string; name: string }[];
  payerEntities: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [values, setValues] = useState(initial);
  const [amountMode, setAmountMode] = useState<AmountMode>(
    initial.amount ? 'exact' : initial.amountMin || initial.amountMax ? 'range' : 'any'
  );

  const set = (key: keyof RequestFilterValues) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  function go(next: RequestFilterValues) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) if (value) query.set(key, value);
    if (status) query.set('status', status);
    const qs = query.toString();
    router.push(qs ? `/?${qs}` : '/');
  }

  function apply(e: React.FormEvent) {
    e.preventDefault();
    go({
      ...values,
      amount: amountMode === 'exact' ? values.amount : '',
      amountMin: amountMode === 'range' ? values.amountMin : '',
      amountMax: amountMode === 'range' ? values.amountMax : '',
    });
  }

  function reset() {
    go({
      q: '',
      requester: '',
      costCentre: '',
      payerEntity: '',
      currency: '',
      amount: '',
      amountMin: '',
      amountMax: '',
      from: '',
      to: '',
      payFrom: '',
      payTo: '',
      noInvoice: '',
    });
  }

  return (
    <form className="filters" onSubmit={apply}>
      {/* Row 1: every field; row 2: the checkbox and the buttons. */}
      <div className="filters-main">
        <div className="filter wide">
          <label htmlFor="f-q">Search</label>
          <input
            id="f-q"
            type="text"
            placeholder="Vendor, invoice no. or #"
            value={values.q}
            onChange={(e) => set('q')(e.target.value)}
          />
        </div>
        <div className="filter">
          <label htmlFor="f-requester">Requester</label>
          <select id="f-requester" value={values.requester} onChange={(e) => set('requester')(e.target.value)}>
            <option value="">Anyone</option>
            {requesters.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="f-cc">Cost centre</label>
          <select id="f-cc" value={values.costCentre} onChange={(e) => set('costCentre')(e.target.value)}>
            <option value="">Any</option>
            {costCentres.map((cc) => (
              <option key={cc.id} value={cc.id}>
                {cc.name}
              </option>
            ))}
          </select>
        </div>
        <div className="filter">
          <label htmlFor="f-payer">Payer entity</label>
          <select id="f-payer" value={values.payerEntity} onChange={(e) => set('payerEntity')(e.target.value)}>
            <option value="">Any</option>
            {payerEntities.map((pe) => (
              <option key={pe.id} value={pe.id}>
                {pe.name}
              </option>
            ))}
          </select>
        </div>
        <div className="filter narrow">
          <label htmlFor="f-currency">Currency</label>
          <select id="f-currency" value={values.currency} onChange={(e) => set('currency')(e.target.value)}>
            <option value="">Any</option>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="filter-group">
          <div className="filter">
            <label htmlFor="f-amount-mode">Amount</label>
            <select id="f-amount-mode" value={amountMode} onChange={(e) => setAmountMode(e.target.value as AmountMode)}>
              <option value="any">Any amount</option>
              <option value="exact">Exactly</option>
              <option value="range">From – to</option>
            </select>
          </div>
          {amountMode === 'exact' && (
            <div className="filter">
              <label htmlFor="f-amount">Exact amount</label>
              <AmountInput id="f-amount" value={values.amount} onChange={set('amount')} />
            </div>
          )}
          {amountMode === 'range' && (
            <>
              <div className="filter">
                <label htmlFor="f-amount-min">From</label>
                <AmountInput id="f-amount-min" value={values.amountMin} onChange={set('amountMin')} />
              </div>
              <div className="filter">
                <label htmlFor="f-amount-max">To</label>
                <AmountInput id="f-amount-max" value={values.amountMax} onChange={set('amountMax')} />
              </div>
            </>
          )}
        </div>
        <div className="filter range">
          <label htmlFor="f-submitted">Submitted</label>
          <DateRangeField
            id="f-submitted"
            from={values.from}
            to={values.to}
            onChange={(from, to) => setValues((v) => ({ ...v, from, to }))}
          />
        </div>
        <div className="filter range">
          <label htmlFor="f-payment-date">Payment date</label>
          <DateRangeField
            id="f-payment-date"
            from={values.payFrom}
            to={values.payTo}
            onChange={(payFrom, payTo) => setValues((v) => ({ ...v, payFrom, payTo }))}
          />
        </div>
      </div>
      <div className="filters-bottom">
        <label className="filter-check">
          <input
            type="checkbox"
            checked={values.noInvoice === '1'}
            onChange={(e) => set('noInvoice')(e.target.checked ? '1' : '')}
          />
          No invoice only
        </label>
        <div className="filter-actions">
          <button type="submit" className="primary">
            Apply
          </button>
          <button type="button" className="secondary" onClick={reset}>
            Reset
          </button>
        </div>
      </div>
    </form>
  );
}
