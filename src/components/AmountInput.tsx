'use client';

import { useRef } from 'react';

// Amount field that shows thousands separators while you type ("10000" →
// "10,000") but hands the parent the plain number ("10000"), which is
// what every Route Handler parses.
function clean(text: string): string {
  const digitsAndDots = text.replace(/[^\d.]/g, '');
  const dot = digitsAndDots.indexOf('.');
  return dot === -1 ? digitsAndDots : digitsAndDots.slice(0, dot + 1) + digitsAndDots.slice(dot + 1).replace(/\./g, '');
}

function withSeparators(raw: string): string {
  const [whole, fraction] = raw.split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

export default function AmountInput({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (raw: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const typed = e.target.value;
    const caret = e.target.selectionStart ?? typed.length;
    // Keep the caret after the same digit once commas are re-inserted.
    const digitsBeforeCaret = clean(typed.slice(0, caret)).length;
    const raw = clean(typed);
    onChange(raw);
    requestAnimationFrame(() => {
      const shown = withSeparators(raw);
      let pos = 0;
      for (let seen = 0; pos < shown.length && seen < digitsBeforeCaret; pos++) {
        if (shown[pos] !== ',') seen++;
      }
      ref.current?.setSelectionRange(pos, pos);
    });
  }

  return (
    <input ref={ref} id={id} type="text" inputMode="decimal" value={withSeparators(clean(value))} onChange={handleChange} />
  );
}
