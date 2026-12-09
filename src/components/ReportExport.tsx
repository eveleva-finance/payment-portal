'use client';

import { useEffect, useRef, useState } from 'react';

// "Export ▾" next to Apply on a report: downloads the report for the period
// on screen as Excel or CSV, or prints it (the browser's "Save as PDF").
export default function ReportExport({ report, from, to }: { report: string; from: string; to: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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

  const href = (format: string) => `/api/reports/${report}/export?format=${format}&from=${from}&to=${to}`;

  return (
    <div className="export-menu" ref={ref}>
      <button
        type="button"
        className="secondary"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        Export ▾
      </button>
      {open && (
        <div className="export-pop" role="menu">
          <a role="menuitem" href={href('xlsx')} download onClick={() => setOpen(false)}>
            <strong>Excel</strong>
            <span>.xlsx — one sheet per table</span>
          </a>
          <a role="menuitem" href={href('csv')} download onClick={() => setOpen(false)}>
            <strong>CSV</strong>
            <span>for Google Sheets (File → Import) or any spreadsheet</span>
          </a>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              window.print();
            }}
          >
            <strong>PDF</strong>
            <span>print, then choose &ldquo;Save as PDF&rdquo;</span>
          </button>
        </div>
      )}
    </div>
  );
}
