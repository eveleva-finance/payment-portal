// Downloads of the reports (src/lib/reports.ts) as Excel or CSV, for the
// period and column filters on screen. Each report becomes one or more tables ("sheets") with
// the same values and wording the page shows; Excel gets one worksheet per
// table, CSV puts them one after another. PDF isn't made here — the page
// prints itself (see print styles in globals.css).

import ExcelJS from 'exceljs';
import { formatDate, formatDateTime } from './labels';
import type { FilterParams } from './columnFilters';
import {
  approvalPerformance,
  costCentreSpend,
  formatDuration,
  spendStatus,
  vendorRegister,
  PERSON_COLUMNS,
  SPEND_REQUEST_COLUMNS,
  SPEND_SUMMARY_COLUMNS,
  STAGE_COLUMNS,
  VENDOR_COLUMNS,
  type Period,
} from './reports';

export const REPORTS = {
  'approval-performance': 'Approval Performance',
  'vendor-register': 'Vendor Register',
  'cost-centre-spend': 'Cost Centre Spend',
} as const;
export type ReportKey = keyof typeof REPORTS;

type Cell = string | number;
interface Sheet {
  name: string;
  columns: string[];
  rows: Cell[][];
}

const dur = (ms: number | null) => (ms === null ? '' : formatDuration(ms));
const day = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const periodLabel = (p: Period) => `${day(p.from)} – ${day(p.to)}`;

const labels = (columns: { label: string }[]) => columns.map((c) => c.label);

// One sheet per table, with the page's columns in the page's order and the
// same filters applied. Amounts are plain numbers, currency in its own column.
async function build(report: ReportKey, period: Period, p: FilterParams): Promise<{ sheets: Sheet[]; scope: string }> {
  if (report === 'approval-performance') {
    const { stages, people, chips } = await approvalPerformance(period, p);
    return {
      scope: scopeOf(period, chips),
      sheets: [
        {
          name: 'By stage',
          columns: labels(STAGE_COLUMNS),
          rows: stages.map((s) => [
            s.label,
            s.completed,
            s.forward,
            s.returned,
            s.rejected,
            dur(s.averageMs),
            dur(s.medianMs),
            dur(s.longestMs),
            s.waitingNow,
            dur(s.oldestWaitingMs),
          ]),
        },
        {
          name: 'By person',
          columns: labels(PERSON_COLUMNS),
          rows: people.map((x) => [x.actor, x.stage, x.decisions, formatDuration(x.averageMs)]),
        },
      ],
    };
  }
  if (report === 'cost-centre-spend') {
    const { byCostCentre, totals, requests, chips } = await costCentreSpend(period, p);
    return {
      scope: scopeOf(period, chips),
      sheets: [
        {
          name: 'By cost centre',
          columns: ['Cost centre', 'Budget owner', ...labels(SPEND_SUMMARY_COLUMNS).slice(1)],
          rows: [...byCostCentre, ...totals].map((r) => [
            r.costCentre,
            r.owner === '—' ? '' : r.owner,
            r.requests,
            r.approved,
            r.inProgress,
            r.rejected,
            r.approvedAmount,
            r.paidAmount,
            r.inProgressAmount,
            r.currency,
          ]),
        },
        {
          name: 'Requests',
          columns: [...labels(SPEND_REQUEST_COLUMNS).slice(0, 10), 'Approved on', 'Payer entity'],
          rows: requests.map((r) => [
            `#${r.number}`,
            formatDate(r.submittedAt),
            r.costCentre,
            r.requester,
            r.vendor,
            r.amount === null ? '' : Number(r.amount),
            r.currency ?? '',
            spendStatus(r),
            r.ownerApproval,
            r.finalApproval,
            r.approvedOn ? formatDate(r.approvedOn) : '',
            r.payerEntity ?? 'Not set',
          ]),
        },
      ],
    };
  }
  const { rows, summary, chips } = await vendorRegister(period, p);
  return {
    scope: scopeOf(period, chips),
    sheets: [
      {
        name: 'Summary',
        columns: ['Measure', 'Count'],
        rows: [
          ['New vendors', summary.newVendors],
          ['Bank details changed', summary.changes],
          ['Verifications', summary.verifications],
          ['Not verified now', summary.unverifiedNow],
        ],
      },
      {
        name: 'Changes',
        columns: [...labels(VENDOR_COLUMNS).slice(0, 4), 'Previous bank details', ...labels(VENDOR_COLUMNS).slice(4)],
        rows: rows.map((r) => [
          formatDateTime(r.at),
          r.vendor,
          r.change,
          r.details,
          r.previous ?? '',
          r.by,
          r.evidence ? `Request #${r.evidence.number}${r.evidence.fileName ? ` · ${r.evidence.fileName}` : ''}` : '',
        ]),
      },
    ],
  };
}

// "Period: … · Cost centre: IT · …" — what the export covers, on its first lines.
const scopeOf = (period: Period, chips: { label: string }[]) =>
  [`Period: ${periodLabel(period)}`, ...chips.map((c) => c.label)].join(' · ');

export async function reportXlsx(report: ReportKey, period: Period, p: FilterParams): Promise<Buffer> {
  const { sheets, scope } = await build(report, period, p);
  const book = new ExcelJS.Workbook();
  for (const sheet of sheets) {
    const ws = book.addWorksheet(sheet.name);
    ws.addRow([REPORTS[report]]).font = { bold: true, size: 14 };
    ws.addRow([scope]);
    ws.addRow([]);
    const header = ws.addRow(sheet.columns);
    header.font = { bold: true };
    header.eachCell((c) => (c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E6CC' } }));
    sheet.rows.forEach((r) => ws.addRow(r));
    if (!sheet.rows.length) ws.addRow(['No data for this period']);
    ws.columns.forEach((col, i) => {
      const widest = Math.max(sheet.columns[i].length, ...sheet.rows.map((r) => String(r[i] ?? '').length));
      col.width = Math.min(Math.max(widest + 2, 10), 60);
    });
    ws.views = [{ state: 'frozen', ySplit: 4 }];
  }
  return Buffer.from(await book.xlsx.writeBuffer());
}

const csvCell = (v: Cell) => {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// With a byte-order mark so Excel reads Cyrillic correctly; Google Sheets
// imports it as is (File → Import).
export async function reportCsv(report: ReportKey, period: Period, p: FilterParams): Promise<string> {
  const { sheets, scope } = await build(report, period, p);
  const lines: string[] = [csvCell(REPORTS[report]), csvCell(scope)];
  for (const sheet of sheets) {
    lines.push('', csvCell(sheet.name), sheet.columns.map(csvCell).join(','));
    sheet.rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
