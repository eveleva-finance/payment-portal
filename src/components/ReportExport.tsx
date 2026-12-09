'use client';

import { useEffect, useRef, useState } from 'react';

const show = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// "Export" on a report: downloads the period on screen as Excel or CSV, or
// prints it (the browser's "Save as PDF"). A standard menu button — opens
// below, aligned to its right edge; Escape or a click outside closes it.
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
        className="export-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 4v11M7 10l5 5 5-5M5 19h14" />
        </svg>
        Export
        <svg
          className="export-chevron"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M6 9l6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="export-pop" role="menu" aria-label="Export this report">
          <div className="export-head">
            Export {show(from)} – {show(to)}
          </div>
          <a role="menuitem" href={href('xlsx')} download onClick={() => setOpen(false)}>
            <span className="file-badge xlsx">XLSX</span>
            <span className="export-text">
              <span className="export-label">Excel workbook</span>
              <span className="export-hint">One sheet per table</span>
            </span>
          </a>
          <a role="menuitem" href={href('csv')} download onClick={() => setOpen(false)}>
            <span className="file-badge csv">CSV</span>
            <span className="export-text">
              <span className="export-label">CSV file</span>
              <span className="export-hint">For Google Sheets and other tools</span>
            </span>
          </a>
          <div className="export-divider" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              window.print();
            }}
          >
            <span className="file-badge pdf">PDF</span>
            <span className="export-text">
              <span className="export-label">Print or save as PDF</span>
              <span className="export-hint">Opens the print dialog</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
