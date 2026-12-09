'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import AmountInput from './AmountInput';

export interface FilterOption {
  value: string;
  label: string;
}

type Kind =
  | { type: 'select'; param: string; options: FilterOption[] }
  | { type: 'text'; param: string; placeholder?: string }
  | { type: 'amount' }; // the amount / amountMin / amountMax params

// An Excel-style filter in a report's column header: the column title plus
// a funnel button (filled when the column is filtered) that opens a small
// panel for that column. Applying writes the value to the URL, keeping the
// period and the other filters; the page re-renders on the server.
export default function ColumnFilter({
  label,
  kind,
  align = 'left',
}: {
  label: string;
  kind: Kind;
  align?: 'left' | 'right';
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  const keys = kind.type === 'amount' ? ['amount', 'amountMin', 'amountMax'] : [kind.param];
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
      {label}
      <button
        type="button"
        className={active ? 'col-filter-btn active' : 'col-filter-btn'}
        aria-label={`Filter by ${label}${active ? ' (filtered)' : ''}`}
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
      {open && (
        <FilterPanel
          kind={kind}
          params={params}
          align={align}
          label={label}
          onApply={apply}
          onClear={() => apply({})}
        />
      )}
    </span>
  );
}

function FilterPanel({
  kind,
  params,
  align,
  label,
  onApply,
  onClear,
}: {
  kind: Kind;
  params: URLSearchParams;
  align: 'left' | 'right';
  label: string;
  onApply: (values: Record<string, string>) => void;
  onClear: () => void;
}) {
  const [text, setText] = useState(kind.type === 'amount' ? '' : (params.get(kind.param) ?? ''));
  const [mode, setMode] = useState<'exact' | 'range'>(
    params.get('amountMin') || params.get('amountMax') ? 'range' : 'exact'
  );
  const [amount, setAmount] = useState(params.get('amount') ?? '');
  const [min, setMin] = useState(params.get('amountMin') ?? '');
  const [max, setMax] = useState(params.get('amountMax') ?? '');

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (kind.type === 'amount') onApply(mode === 'exact' ? { amount } : { amountMin: min, amountMax: max });
    else onApply({ [kind.param]: text });
  }

  return (
    <form className={`col-filter-pop ${align}`} onSubmit={submit} role="dialog" aria-label={`Filter by ${label}`}>
      {kind.type === 'select' && (
        <div className="col-filter-options" role="listbox" aria-label={label}>
          <button type="button" className={!text ? 'selected' : ''} onClick={() => onApply({})}>
            All
          </button>
          {kind.options.map((o) => (
            <button
              key={o.value}
              type="button"
              className={text === o.value ? 'selected' : ''}
              onClick={() => onApply({ [kind.param]: o.value })}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
      {kind.type === 'text' && (
        <input
          autoFocus
          type="text"
          value={text}
          placeholder={kind.placeholder ?? 'Contains…'}
          onChange={(e) => setText(e.target.value)}
        />
      )}
      {kind.type === 'amount' && (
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
            <AmountInput id="cf-amount" value={amount} onChange={setAmount} />
          ) : (
            <div className="col-filter-range">
              <AmountInput id="cf-amount-min" value={min} onChange={setMin} />
              <span>–</span>
              <AmountInput id="cf-amount-max" value={max} onChange={setMax} />
            </div>
          )}
        </>
      )}
      {kind.type !== 'select' && (
        <div className="col-filter-actions">
          <button type="button" className="secondary" onClick={onClear}>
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
