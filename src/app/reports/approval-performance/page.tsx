import Link from 'next/link';
import { requireRole } from '@/lib/auth';
import { approvalPerformance, formatDuration, reportPeriod } from '@/lib/reports';
import ReportToolbar from '@/components/ReportToolbar';
import ReportHeaders from '@/components/ReportHeaders';
import { filterParams } from '@/lib/columnFilters';

export const dynamic = 'force-dynamic';

const dur = (ms: number | null) => (ms === null ? '—' : formatDuration(ms));

export default async function ApprovalPerformancePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole(['FINANCIAL_CONTROLLER', 'CFO', 'DEPUTY_CFO', 'CEO', 'SUPER_ADMIN']);
  const params = await searchParams;
  const period = reportPeriod({ from: params.from as string | undefined, to: params.to as string | undefined });
  const { stages, people, stageHeaders, peopleHeaders, chips } = await approvalPerformance(
    period,
    filterParams(params)
  );

  return (
    <>
      <p className="breadcrumb">
        <Link href="/reports">← All reports</Link>
      </p>
      <h1>Approval Performance</h1>
      <p className="lead">
        Time each request spent at each stage, from the moment it arrived there to the decision that moved it on. Counts
        cover decisions made in the period; &ldquo;Waiting now&rdquo; is as of today. Times are calendar time, weekends
        included.
      </p>
      <ReportToolbar report="approval-performance" from={period.from} to={period.to} chips={chips} />

      <section className="panel">
        <h2>By stage</h2>
        <table className="report-table">
          <thead>
            <ReportHeaders headers={stageHeaders} />
          </thead>
          <tbody>
            {stages.length === 0 && (
              <tr>
                <td colSpan={10} className="empty-row">
                  No stages match.
                </td>
              </tr>
            )}
            {stages.map((s) => (
              <tr key={s.key}>
                <td>
                  {s.label}
                  <div className="muted small">{s.who}</div>
                </td>
                <td className="num">{s.completed || '—'}</td>
                <td className="num">{s.forward || '—'}</td>
                <td className="num">{s.returned || '—'}</td>
                <td className="num">{s.rejected || '—'}</td>
                <td className="num">{dur(s.averageMs)}</td>
                <td className="num">{dur(s.medianMs)}</td>
                <td className="num">{dur(s.longestMs)}</td>
                <td className="num">{s.waitingNow || '—'}</td>
                <td className="num">{dur(s.oldestWaitingMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h2>By person</h2>
        <table className="report-table">
          <thead>
            <ReportHeaders headers={peopleHeaders} />
          </thead>
          <tbody>
            {people.length === 0 && (
              <tr>
                <td colSpan={4} className="empty-row">
                  No decisions match.
                </td>
              </tr>
            )}
            {people.map((p) => (
              <tr key={`${p.actor}-${p.stage}`}>
                <td>{p.actor}</td>
                <td>{p.stage}</td>
                <td className="num">{p.decisions}</td>
                <td className="num">{formatDuration(p.averageMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
