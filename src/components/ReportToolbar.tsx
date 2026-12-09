'use client';

import { useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import DateRangeField from './DateRangeField';
import ReportExport from './ReportExport';

const show = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Above a report: the period (with Apply), the column filters in force as
// removable chips, and Export — which downloads what's on screen. The
// filters themselves are set in the table headers (ColumnFilter).
export default function ReportToolbar({
  report,
  from,
  to,
  chips,
}: {
  report: string;
  from: string;
  to: string;
  chips: { label: string; params: string[] }[];
}) {
  return <Toolbar key={`${from}-${to}`} report={report} from={from} to={to} chips={chips} />;
}

function Toolbar({
  report,
  from,
  to,
  chips,
}: {
  report: string;
  from: string;
  to: string;
  chips: { label: string; params: string[] }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [range, setRange] = useState({ from, to });

  const go = (next: URLSearchParams) => {
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  };

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const next = new URLSearchParams(params.toString());
    next.delete('from');
    next.delete('to');
    if (range.from) next.set('from', range.from);
    if (range.to) next.set('to', range.to);
    go(next);
  }

  function remove(keys: string[]) {
    const next = new URLSearchParams(params.toString());
    for (const k of keys) next.delete(k);
    go(next);
  }

  const applied = new URLSearchParams(params.toString());
  applied.set('from', from);
  applied.set('to', to);

  return (
    <>
      {/* On paper (Export → PDF) the controls are hidden, so the period and filters are spelled out. */}
      <p className="print-only">{[`Period: ${show(from)} – ${show(to)}`, ...chips.map((c) => c.label)].join(' · ')}</p>
      <form className="report-toolbar" onSubmit={apply}>
        <div className="report-toolbar-period">
          <label htmlFor="report-period">Period</label>
          <DateRangeField
            id="report-period"
            from={range.from}
            to={range.to}
            onChange={(f, t) => setRange({ from: f, to: t })}
          />
        </div>
        <button type="submit" className="primary">
          Apply
        </button>
        <ReportExport report={report} query={applied.toString()} label={`${show(from)} – ${show(to)}`} />
      </form>
      {chips.length > 0 && (
        <div className="filter-chips" aria-label="Filters in force">
          <span className="filter-chips-title">Filtered by</span>
          {chips.map((c) => (
            <span key={c.label} className="filter-chip">
              {c.label}
              <button type="button" aria-label={`Remove filter ${c.label}`} onClick={() => remove(c.params)}>
                ×
              </button>
            </span>
          ))}
          <button type="button" className="filter-chips-clear" onClick={() => remove(chips.flatMap((c) => c.params))}>
            Clear all
          </button>
        </div>
      )}
    </>
  );
}
