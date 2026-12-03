'use client';

import { useState } from 'react';
import { formatPayDay, isWorkingDay, nextPaymentRuns } from '@/lib/paymentDays';

// Today in the approver's own calendar, YYYY-MM-DD.
export function localToday(): string {
  return new Date().toLocaleDateString('en-CA');
}

export function defaultPayOn(): string {
  return nextPaymentRuns(localToday(), 1)[0];
}

// Picks when an approved request is paid: the next three payment runs
// (Tue/Thu) as one-click choices, or any other working day; optionally the
// "urgent" flag (the CFO's). See src/lib/paymentDays.ts.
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
  const runs = nextPaymentRuns(today, 3);
  const [other, setOther] = useState(!runs.includes(value));

  return (
    <div className="field-row">
      <label htmlFor={`${id}-other`}>Payment date</label>
      <div className="pay-days" role="group" aria-label="Payment date">
        {runs.map((day) => (
          <button
            key={day}
            type="button"
            className={!other && day === value ? 'pay-day selected' : 'pay-day'}
            aria-pressed={!other && day === value}
            onClick={() => {
              setOther(false);
              onChange(day);
            }}
          >
            {formatPayDay(day, false)}
          </button>
        ))}
        <button
          type="button"
          className={other ? 'pay-day selected' : 'pay-day'}
          aria-pressed={other}
          onClick={() => {
            if (!other) onChange(''); // nothing chosen until a date is picked below
            setOther(true);
          }}
        >
          Other working day…
        </button>
      </div>
      {other && (
        <input
          id={`${id}-other`}
          type="date"
          className="pay-other"
          min={today}
          value={runs.includes(value) ? '' : value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {other && value && !isWorkingDay(value) && <div className="field-error">Pick a working day (Mon–Fri)</div>}
      <p className="hint">Payment runs are on Tuesdays and Thursdays.</p>
      {onUrgent && (
        <label className="checkbox-row">
          <input type="checkbox" checked={!!urgent} onChange={(e) => onUrgent(e.target.checked)} />
          Urgent — needs more attention
        </label>
      )}
    </div>
  );
}
