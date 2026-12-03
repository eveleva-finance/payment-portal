'use client';

import { useEffect, useRef, useState } from 'react';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const DAY_MS = 24 * 60 * 60 * 1000;

const addDays = (iso: string, days: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
const show = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const localToday = () => new Date().toLocaleDateString('en-CA');

// One field for a date range: it shows "01/12/2026 – 15/12/2026" (or "Any
// date") and opens a calendar where the first click sets the start and the
// second the end (clicking the same day twice gives a one-day range). Either
// end may be left open by clearing. Values are YYYY-MM-DD strings, '' when
// unset — the same `from` / `to` the filters keep in the URL. No library.
export default function DateRangeField({
  id,
  from,
  to,
  onChange,
}: {
  id: string;
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState((from || to || localToday()).slice(0, 7)); // YYYY-MM
  const [hover, setHover] = useState('');
  // While picking: the start is chosen and the end isn't yet.
  const picking = !!from && !to && open;
  const ref = useRef<HTMLDivElement>(null);

  // Close on a click outside or Escape.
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

  function pick(day: string) {
    if (!from || to) return onChange(day, ''); // start a new range
    if (day < from) return onChange(day, ''); // earlier than the start: that's the new start
    onChange(from, day);
    setOpen(false);
  }

  const label =
    from && to
      ? from === to
        ? show(from)
        : `${show(from)} – ${show(to)}`
      : from
        ? `From ${show(from)}`
        : to
          ? `Until ${show(to)}`
          : '';

  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const lead = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7; // weeks start Monday
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const end = to || (picking ? hover : '');
  const today = localToday();

  return (
    <div className="range-field" ref={ref}>
      <button
        id={id}
        type="button"
        className={label ? 'range-input' : 'range-input empty'}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{label || 'Any date'}</span>
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          aria-hidden="true"
        >
          <rect x="3.5" y="5" width="17" height="15" rx="2" />
          <path d="M3.5 9.5h17M8 3v4M16 3v4" strokeLinecap="round" />
        </svg>
      </button>
      {label && (
        <button type="button" className="range-clear" aria-label="Clear dates" onClick={() => onChange('', '')}>
          ×
        </button>
      )}
      {open && (
        <div className="range-pop" role="dialog" aria-label="Choose a date range">
          <div className="cal-head">
            <button type="button" className="cal-nav" aria-label="Previous month" onClick={() => shift(-1)}>
              ‹
            </button>
            <span>
              {MONTHS[m - 1]} {y}
            </span>
            <button type="button" className="cal-nav" aria-label="Next month" onClick={() => shift(1)}>
              ›
            </button>
          </div>
          <div className="cal-grid">
            {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => (
              <span key={d} className="cal-dow">
                {d}
              </span>
            ))}
            {Array.from({ length: lead }, (_, i) => (
              <span key={`lead-${i}`} />
            ))}
            {Array.from({ length: daysInMonth }, (_, i) => {
              const day = addDays(first, i);
              const isEdge = day === from || day === to;
              const inRange = !!from && !!end && day > from && day < end;
              const cls = ['cal-day', isEdge && 'selected', inRange && 'in-range', day === today && 'today']
                .filter(Boolean)
                .join(' ');
              return (
                <button
                  key={day}
                  type="button"
                  className={cls}
                  aria-label={show(day)}
                  aria-pressed={isEdge}
                  onClick={() => pick(day)}
                  onMouseEnter={() => setHover(day)}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <div className="range-foot">
            <span className="muted">{picking ? 'Now pick the end date' : 'Pick the start date'}</span>
            <button type="button" className="range-link" onClick={() => onChange('', '')}>
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
