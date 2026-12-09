// Downloads of the two reports (src/lib/reports.ts) as Excel or CSV, for the
// period on screen. Each report becomes one or more tables ("sheets") with
// the same values and wording the page shows; Excel gets one worksheet per
// table, CSV puts them one after another. PDF isn't made here — the page
// prints itself (see print styles in globals.css).

import ExcelJS from 'exceljs';
import { formatDateTime } from './labels';
import { approvalPerformance, formatDuration, vendorRegister, type Period } from './reports';

export const REPORTS = {
  'approval-performance': 'Approval Performance',
  'vendor-register': 'Vendor Register',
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

async function sheetsFor(report: ReportKey, period: Period): Promise<Sheet[]> {
  if (report === 'approval-performance') {
    const { stages, people } = await approvalPerformance(period);
    return [
      {
        name: 'By stage',
        columns: [
          'Stage',
          'Who',
          'Decided',
          'Moved on',
          'Returned',
          'Rejected',
          'Average',
          'Median',
          'Longest',
          'Waiting now',
          'Oldest waiting',
        ],
        rows: stages.map((s) => [
          s.label,
          s.who,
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
        columns: ['Person', 'Stage', 'Decisions', 'Average time to decide'],
        rows: people.map((p) => [p.actor, p.stage, p.decisions, formatDuration(p.averageMs)]),
      },
    ];
  }
  const { rows, summary } = await vendorRegister(period);
  return [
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
      columns: ['When', 'Vendor', 'Change', 'Bank details', 'Previous bank details', 'By', 'Request', 'Invoice file'],
      rows: rows.map((r) => [
        formatDateTime(r.at),
        r.vendor,
        r.change,
        r.details,
        r.previous ?? '',
        r.by,
        r.evidence ? `#${r.evidence.number}` : '',
        r.evidence?.fileName ?? '',
      ]),
    },
  ];
}

export async function reportXlsx(report: ReportKey, period: Period): Promise<Buffer> {
  const book = new ExcelJS.Workbook();
  for (const sheet of await sheetsFor(report, period)) {
    const ws = book.addWorksheet(sheet.name);
    ws.addRow([REPORTS[report]]).font = { bold: true, size: 14 };
    ws.addRow([`Period: ${periodLabel(period)}`]);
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
export async function reportCsv(report: ReportKey, period: Period): Promise<string> {
  const lines: string[] = [csvCell(REPORTS[report]), csvCell(`Period: ${periodLabel(period)}`)];
  for (const sheet of await sheetsFor(report, period)) {
    lines.push('', csvCell(sheet.name), sheet.columns.map(csvCell).join(','));
    sheet.rows.forEach((r) => lines.push(r.map(csvCell).join(',')));
  }
  return '﻿' + lines.join('\r\n') + '\r\n';
}
