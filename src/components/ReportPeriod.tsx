'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import DateRangeField from './DateRangeField';
import ReportExport from './ReportExport';

// The period a report covers, kept in the URL (?from=&to=) like the
// Requests filters. Clearing it falls back to the report's default period.
export default function ReportPeriod({ report, from, to }: { report: string; from: string; to: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [range, setRange] = useState({ from, to });

  function apply(e: React.FormEvent) {
    e.preventDefault();
    const query = new URLSearchParams();
    if (range.from) query.set('from', range.from);
    if (range.to) query.set('to', range.to);
    const qs = query.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  const show = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
  return (
    <>
      {/* On paper (Export → PDF) the controls are hidden, so the period is spelled out instead. */}
      <p className="print-only">
        Period: {show(from)} – {show(to)}
      </p>
      <form className="report-period" onSubmit={apply}>
        <div className="report-period-field">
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
        {/* Exports the period shown on the page (the one last applied). */}
        <ReportExport report={report} from={from} to={to} />
      </form>
    </>
  );
}
