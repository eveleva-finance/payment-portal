export const runtime = 'nodejs';

import { NextRequest, NextResponse } from 'next/server';
import { requireApiUser, AuthError } from '@/lib/auth';
import { canViewReports } from '@/lib/permissions';
import { reportPeriod } from '@/lib/reports';
import { filterParams } from '@/lib/columnFilters';
import { REPORTS, reportCsv, reportXlsx, type ReportKey } from '@/lib/reportExport';

// A report for ?from=&to= and the report filters as a download: ?format=xlsx (Excel) or csv.
export async function GET(req: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  const { report } = await params;
  try {
    const user = await requireApiUser();
    if (!canViewReports(user)) throw new AuthError('Not allowed', 403);
  } catch (err) {
    if (err instanceof AuthError) return NextResponse.json({ error: err.message }, { status: err.status });
    throw err;
  }
  if (!(report in REPORTS)) return NextResponse.json({ error: 'Unknown report' }, { status: 404 });
  const format = req.nextUrl.searchParams.get('format');
  if (format !== 'xlsx' && format !== 'csv')
    return NextResponse.json({ error: 'Choose format=xlsx or csv' }, { status: 400 });

  const period = reportPeriod({
    from: req.nextUrl.searchParams.get('from') ?? undefined,
    to: req.nextUrl.searchParams.get('to') ?? undefined,
  });
  const filters = filterParams(Object.fromEntries(req.nextUrl.searchParams));
  const fileName = `${report}_${period.from}_${period.to}.${format}`;
  const body =
    format === 'xlsx'
      ? await reportXlsx(report as ReportKey, period, filters)
      : await reportCsv(report as ReportKey, period, filters);
  return new NextResponse(body as unknown as BodyInit, {
    headers: {
      'Content-Type':
        format === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'no-store',
    },
  });
}
