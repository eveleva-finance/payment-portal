'use client';

import { useState } from 'react';
import {
  addDays,
  formatPayDay,
  holidayName,
  isWeekend,
  isWorkingDay,
  nextPaymentRun,
  weekdayOf,
} from '@/lib/paymentDays';

// Today in the approver's own calendar, YYYY-MM-DD.
export function localToday(): string {
  return new Date().toLocaleDateString('en-CA');
}

export function defaultPayOn(): string {
  return nextPaymentRun(localToday());
}

// Picks when an approved request is paid: the next payment run (Tuesday or
// Friday) in one click, or "Other working day…" with a calendar where
// weekends and Ukrainian / US public holidays are marked and can't be
// chosen; optionally the "urgent" flag (the CFO's). See src/lib/paymentDays.ts.
export default function PaymentDatePicker({
  id,
  value,
  onChange,
  urgent,
  onUrgent,
}: {
  id: string;
  value: string;
  onChange: (iso: string) => void;
  urgent?: boolean;
  onUrgent?: (urgent: boolean) => void;
}) {
  const today = localToday();
  const run = nextPaymentRun(today);
  const [other, setOther] = useState(value !== run);
  // The calendar folds away once a day is picked; "Other working day…" opens it again.
  const [calendarOpen, setCalendarOpen] = useState(value !== run && !value);

  return (
    <div className="field-row">
      <label id={`${id}-label`}>Payment date</label>
      <div className="pay-days" role="group" aria-labelledby={`${id}-label`}>
        <button
          type="button"
          className={!other ? 'pay-day selected' : 'pay-day'}
          aria-pressed={!other}
          onClick={() => {
            setOther(false);
            setCalendarOpen(false);
            onChange(run);
          }}
        >
          {formatPayDay(run, false)}
          <span className="pay-day-note"> · next payment run</span>
        </button>
        <button
          type="button"
          className={other ? 'pay-day selected' : 'pay-day'}
          aria-pressed={other}
          onClick={() => {
            if (!other) onChange(''); // nothing chosen until a day is picked in the calendar
            setOther(true);
            setCalendarOpen(true);
          }}
        >
          Other working day…
        </button>
      </div>
      {other && calendarOpen && (
        <WorkingDayCalendar
          value={value}
          min={today}
          onChange={(day) => {
            onChange(day);
            setCalendarOpen(false);
          }}
        />
      )}
      <p className="hint">
        {other && value ? (
          <>
            Selected: <strong>{formatPayDay(value)}</strong>.{' '}
          </>
        ) : null}
        Payment runs are on Tuesdays and Fridays.
      </p>
      {onUrgent && (
        <label className="checkbox-row">
          <input type="checkbox" checked={!!urgent} onChange={(e) => onUrgent(e.target.checked)} />
          Urgent — needs more attention
        </label>
      )}
    </div>
  );
}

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

// A month grid (Mon–Sun) where only working days from `min` on can be
// picked; weekends are greyed out and public holidays marked, with their
// name as a tooltip.
function WorkingDayCalendar({ value, min, onChange }: { value: string; min: string; onChange: (iso: string) => void }) {
  const [month, setMonth] = useState((value || min).slice(0, 7)); // YYYY-MM
  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const lead = (weekdayOf(first) + 6) % 7; // days before the 1st, weeks starting Monday
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const shift = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));

  return (
    <div className="cal">
      <div className="cal-head">
        <button
          type="button"
          className="cal-nav"
          aria-label="Previous month"
          disabled={month <= min.slice(0, 7)}
          onClick={() => shift(-1)}
        >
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
          const holiday = holidayName(day);
          const weekend = isWeekend(day);
          const past = day < min;
          const cls = [
            'cal-day',
            weekend && 'weekend',
            holiday && 'holiday',
            day === value && 'selected',
            day === min && 'today',
          ]
            .filter(Boolean)
            .join(' ');
          return (
            <button
              key={day}
              type="button"
              className={cls}
              disabled={past || !isWorkingDay(day)}
              title={holiday ?? (weekend ? 'Weekend' : undefined)}
              aria-label={`${formatPayDay(day)}${holiday ? ` — ${holiday}` : weekend ? ' — weekend' : ''}`}
              aria-pressed={day === value}
              onClick={() => onChange(day)}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <div className="cal-legend">
        <span>
          <i className="swatch weekend" /> Weekend
        </span>
        <span>
          <i className="swatch holiday" /> Public holiday (UA / US) — hover for the name
        </span>
      </div>
    </div>
  );
}
