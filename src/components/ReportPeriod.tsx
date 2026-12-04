'use client';

import { useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import DateRangeField from './DateRangeField';

// The period a report covers, kept in the URL (?from=&to=) like the
// Requests filters. Clearing it falls back to the report's default period.
export default function ReportPeriod({ from, to }: { from: string; to: string }) {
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

  return (
    <form className="report-period" onSubmit={apply}>
      <div>
        <label htmlFor="report-period">Period</label>
        <DateRangeField id="report-period" from={range.from} to={range.to} onChange={(f, t) => setRange({ from: f, to: t })} />
      </div>
      <button type="submit" className="primary">
        Apply
      </button>
    </form>
  );
}
