'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import AmountInput from './AmountInput';
import DateRangeField from './DateRangeField';
import ReportExport from './ReportExport';

export interface ReportFilterValues {
  q: string;
  costCentre: string;
  requester: string;
  currency: string;
  amount: string;
  amountMin: string;
  amountMax: string;
}

type AmountMode = 'any' | 'exact' | 'range';

const show = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// A report's period and filters, kept in the URL like the Requests list's
// (the same fields, filtering the same way — see src/lib/requestFilters.ts).
// `vendorOnly` reports (the vendor register) take just the vendor search.
// Export downloads what's on screen: the applied period and filters.
type Props = {
  report: string;
  from: string;
  to: string;
  initial: ReportFilterValues;
  options: { costCentres: { id: string; name: string }[]; requesters: string[]; currencies: string[] };
  vendorOnly?: boolean;
};

// Remounted whenever the applied period or filters change (Apply, Reset, the
// back button), so the fields always show what the URL says.
export default function ReportFilters(props: Props) {
  return <ReportFiltersForm key={JSON.stringify([props.from, props.to, props.initial])} {...props} />;
}

function ReportFiltersForm({ report, from, to, initial, options, vendorOnly = false }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const [range, setRange] = useState({ from, to });
  const [values, setValues] = useState(initial);
  const [amountMode, setAmountMode] = useState<AmountMode>(
    initial.amount ? 'exact' : initial.amountMin || initial.amountMax ? 'range' : 'any'
  );
  const set = (key: keyof ReportFilterValues) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const query = new URLSearchParams();
    if (range.from) query.set('from', range.from);
    if (range.to) query.set('to', range.to);
    const chosen: ReportFilterValues = {
      ...values,
      amount: amountMode === 'exact' ? values.amount : '',
      amountMin: amountMode === 'range' ? values.amountMin : '',
      amountMax: amountMode === 'range' ? values.amountMax : '',
    };
    for (const [key, value] of Object.entries(chosen)) if (value.trim()) query.set(key, value.trim());
    const qs = query.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  // The applied state, for Export and the printed page.
  const applied = new URLSearchParams({ from, to });
  for (const [key, value] of Object.entries(initial)) if (value) applied.set(key, value);
  const costCentreName = options.costCentres.find((c) => c.id === initial.costCentre)?.name;
  const summary = [
    `Period: ${show(from)} – ${show(to)}`,
    initial.q && `Search: “${initial.q}”`,
    costCentreName && `Cost centre: ${costCentreName}`,
    initial.requester && `Requester: ${initial.requester}`,
    initial.currency && `Currency: ${initial.currency}`,
    initial.amount && `Amount: ${initial.amount}`,
    (initial.amountMin || initial.amountMax) && `Amount: ${initial.amountMin || '…'} – ${initial.amountMax || '…'}`,
  ].filter(Boolean);

  return (
    <>
      {/* On paper (Export → PDF) the controls are hidden, so the period and filters are spelled out. */}
      <p className="print-only">{summary.join(' · ')}</p>
      <form className="filters report-filters panel" onSubmit={apply}>
        <div className="filters-main">
          <div className="filter range">
            <label htmlFor="report-period">Period</label>
            <DateRangeField
              id="report-period"
              from={range.from}
              to={range.to}
              onChange={(f, t) => setRange({ from: f, to: t })}
            />
          </div>
          <div className="filter wide">
            <label htmlFor="rf-q">{vendorOnly ? 'Vendor' : 'Search'}</label>
            <input
              id="rf-q"
              type="text"
              placeholder={vendorOnly ? 'Vendor name' : 'Vendor, invoice no. or #'}
              value={values.q}
              onChange={(e) => set('q')(e.target.value)}
            />
          </div>
          {!vendorOnly && (
            <>
              <div className="filter">
                <label htmlFor="rf-cc">Cost centre</label>
                <select id="rf-cc" value={values.costCentre} onChange={(e) => set('costCentre')(e.target.value)}>
                  <option value="">Any</option>
                  {options.costCentres.map((cc) => (
                    <option key={cc.id} value={cc.id}>
                      {cc.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter">
                <label htmlFor="rf-requester">Requester</label>
                <select id="rf-requester" value={values.requester} onChange={(e) => set('requester')(e.target.value)}>
                  <option value="">Anyone</option>
                  {options.requesters.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter narrow">
                <label htmlFor="rf-currency">Currency</label>
                <select id="rf-currency" value={values.currency} onChange={(e) => set('currency')(e.target.value)}>
                  <option value="">Any</option>
                  {options.currencies.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="filter-group">
                <div className="filter">
                  <label htmlFor="rf-amount-mode">Amount</label>
                  <select
                    id="rf-amount-mode"
                    value={amountMode}
                    onChange={(e) => setAmountMode(e.target.value as AmountMode)}
                  >
                    <option value="any">Any amount</option>
                    <option value="exact">Exactly</option>
                    <option value="range">From – to</option>
                  </select>
                </div>
                {amountMode === 'exact' && (
                  <div className="filter">
                    <label htmlFor="rf-amount">Exact amount</label>
                    <AmountInput id="rf-amount" value={values.amount} onChange={set('amount')} />
                  </div>
                )}
                {amountMode === 'range' && (
                  <>
                    <div className="filter">
                      <label htmlFor="rf-amount-min">From</label>
                      <AmountInput id="rf-amount-min" value={values.amountMin} onChange={set('amountMin')} />
                    </div>
                    <div className="filter">
                      <label htmlFor="rf-amount-max">To</label>
                      <AmountInput id="rf-amount-max" value={values.amountMax} onChange={set('amountMax')} />
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
        <div className="filters-bottom">
          <button type="submit" className="primary">
            Apply
          </button>
          <button type="button" className="secondary" onClick={() => router.push(pathname)}>
            Reset
          </button>
          <ReportExport report={report} query={applied.toString()} label={`${show(from)} – ${show(to)}`} />
        </div>
      </form>
    </>
  );
}
