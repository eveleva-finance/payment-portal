'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AmountInput from './AmountInput';
import DateRangeField from './DateRangeField';
import type { ColumnHeader } from '@/lib/columnFilters';

// The URL params a column's filter uses — the same rule as paramsOf() in
// src/lib/columnFilters.ts, which reads them on the server.
const paramsOf = (h: ColumnHeader) =>
  h.kind === 'number' ? [`${h.key}Min`, `${h.key}Max`] : h.kind === 'date' ? [`${h.key}From`, `${h.key}To`] : [h.key];

// An Excel-style filter in a report's column header: the column title plus
// a funnel button (filled when the column is filtered) that opens a small
// panel for that column — a list to pick from, a "contains" box, a number
// (exactly or from–to) or a date range. Applying writes it to the URL,
// keeping the period and the other filters; the page re-renders on the server.
export default function ColumnFilter({ header, align = 'left' }: { header: ColumnHeader; align?: 'left' | 'right' }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  const keys = paramsOf(header);
  const active = keys.some((k) => params.get(k));

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  function apply(values: Record<string, string>) {
    const next = new URLSearchParams(params.toString());
    for (const k of keys) next.delete(k);
    for (const [k, v] of Object.entries(values)) if (v.trim()) next.set(k, v.trim());
    setOpen(false);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return (
    <span className="col-filter" ref={ref}>
      {header.label}
      <button
        type="button"
        className={active ? 'col-filter-btn active' : 'col-filter-btn'}
        aria-label={`Filter by ${header.label}${active ? ' (filtered)' : ''}`}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill={active ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3 5h18l-7 8.5V19l-4 2v-7.5L3 5z" />
        </svg>
      </button>
      {open && <FilterPanel header={header} params={params} align={align} onApply={apply} />}
    </span>
  );
}

function FilterPanel({
  header,
  params,
  align,
  onApply,
}: {
  header: ColumnHeader;
  params: URLSearchParams;
  align: 'left' | 'right';
  onApply: (values: Record<string, string>) => void;
}) {
  const k = header.key;
  const [text, setText] = useState(params.get(k) ?? '');
  const [min, setMin] = useState(params.get(`${k}Min`) ?? '');
  const [max, setMax] = useState(params.get(`${k}Max`) ?? '');
  const [mode, setMode] = useState<'exact' | 'range'>(
    params.get(`${k}Min`) && params.get(`${k}Min`) === params.get(`${k}Max`)
      ? 'exact'
      : params.get(`${k}Min`) || params.get(`${k}Max`)
        ? 'range'
        : 'exact'
  );
  const [range, setRange] = useState({ from: params.get(`${k}From`) ?? '', to: params.get(`${k}To`) ?? '' });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (header.kind === 'number')
      onApply(mode === 'exact' ? { [`${k}Min`]: min, [`${k}Max`]: min } : { [`${k}Min`]: min, [`${k}Max`]: max });
    else if (header.kind === 'date') onApply({ [`${k}From`]: range.from, [`${k}To`]: range.to });
    else onApply({ [k]: text });
  }

  return (
    <form
      className={`col-filter-pop ${align}`}
      onSubmit={submit}
      role="dialog"
      aria-label={`Filter by ${header.label}`}
    >
      {header.kind === 'select' && (
        <div className="col-filter-options" role="listbox" aria-label={header.label}>
          <button type="button" className={!text ? 'selected' : ''} onClick={() => onApply({})}>
            All
          </button>
          {(header.options ?? []).map((o) => (
            <button key={o} type="button" className={text === o ? 'selected' : ''} onClick={() => onApply({ [k]: o })}>
              {o}
            </button>
          ))}
        </div>
      )}
      {header.kind === 'text' && (
        <input autoFocus type="text" value={text} placeholder="Contains…" onChange={(e) => setText(e.target.value)} />
      )}
      {header.kind === 'number' && (
        <>
          <div className="col-filter-modes">
            <button type="button" className={mode === 'exact' ? 'selected' : ''} onClick={() => setMode('exact')}>
              Exactly
            </button>
            <button type="button" className={mode === 'range' ? 'selected' : ''} onClick={() => setMode('range')}>
              From – to
            </button>
          </div>
          {mode === 'exact' ? (
            <AmountInput id={`cf-${k}`} value={min} onChange={setMin} />
          ) : (
            <div className="col-filter-range">
              <AmountInput id={`cf-${k}-min`} value={min} onChange={setMin} />
              <span>–</span>
              <AmountInput id={`cf-${k}-max`} value={max} onChange={setMax} />
            </div>
          )}
          {header.unit && <p className="col-filter-unit">In {header.unit}</p>}
        </>
      )}
      {header.kind === 'date' && (
        <DateRangeField
          id={`cf-${k}`}
          from={range.from}
          to={range.to}
          onChange={(from, to) => setRange({ from, to })}
        />
      )}
      {header.kind !== 'select' && (
        <div className="col-filter-actions">
          <button type="button" className="secondary" onClick={() => onApply({})}>
            Clear
          </button>
          <button type="submit" className="primary">
            Apply
          </button>
        </div>
      )}
    </form>
  );
}
