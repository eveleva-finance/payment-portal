'use client';

import { useId, useState } from 'react';

export interface VendorOption {
  name: string;
  verified: boolean;
  bankTail: string | null; // e.g. "IBAN …5001", to tell similar names apart
}

// Type-ahead over the vendors already in the beneficiary registry (the
// Beneficiaries page), so a mandate's vendor is picked, not retyped — a
// mandate can only be created for a vendor that's on file, matched by name.
export default function VendorPicker({
  id,
  value,
  onChange,
  vendors,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  vendors: VendorOption[];
}) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);

  const query = value.trim().toLowerCase();
  const matches = vendors.filter((v) => v.name.toLowerCase().includes(query));

  function pick(vendor: VendorOption) {
    onChange(vendor.name);
    setOpen(false);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setHighlight((h) => (matches.length ? (h + step + matches.length) % matches.length : 0));
    } else if (e.key === 'Enter' && open && matches[highlight]) {
      e.preventDefault(); // pick the vendor, don't submit the form
      pick(matches[highlight]);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="combo">
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder="Start typing a vendor name"
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setHighlight(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={handleKeyDown}
      />
      {open && (
        <ul className="combo-list" id={listId} role="listbox">
          {matches.length === 0 ? (
            <li className="muted">
              {vendors.length
                ? 'No vendor matches — check the spelling on the Beneficiaries page.'
                : 'No vendors yet — one appears once a request for it is confirmed.'}
            </li>
          ) : (
            matches.map((v, i) => (
              <li
                key={v.name}
                role="option"
                aria-selected={i === highlight}
                className={i === highlight ? 'active' : undefined}
                // mousedown, not click: it fires before the input's blur closes the list
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(v);
                }}
                onMouseEnter={() => setHighlight(i)}
              >
                <span>{v.name}</span>
                {v.verified ? (
                  <span className="verified-badge">✓ Verified</span>
                ) : (
                  <span className="unverified-badge">Not verified</span>
                )}
                {v.bankTail && <span className="combo-tail">{v.bankTail}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
